// Painel de notícias — motor de coleta (Supabase Edge Function).
//
// Fontes oficiais (seção 2.2 da especificação) + imprensa geral (G1, Agência Brasil, Jota,
// Poder360), essa última sempre filtrada por palavra-chave de setor. As fontes sem RSS
// confirmado (ou que exigem ler a página em HTML) entram depois, conforme forem testadas.
//
// Como implantar:
//   1. No painel do Supabase: Edge Functions → Create a new function → nome "noticias-coletar" → cole este código.
//   2. Rode antes o script modelos/noticias.sql (cria as tabelas "noticias" e "noticias_config").
//   3. Depois de implantada, rode modelos/noticias-cron.sql para agendar as chamadas automáticas.
//
// Identificação: todo pedido HTTP sai com o cabeçalho User-Agent abaixo, nunca se passando por navegador.

import { createClient } from 'jsr:@supabase/supabase-js@2';

const USER_AGENT = 'Painel interno Consultec';
const MIN_INTERVAL_MIN = 30; // nunca consultar a mesma fonte de novo antes disso

// Fontes com RSS confirmado (seção 2.2 da especificação). "generic: true" marca a fonte de
// serviços gerais do gov.br, que não é feita de notícias — só entra no painel o que bater
// com alguma palavra-chave de setor (senão o painel enche de item fora de contexto).
const SOURCES = [
  {
    name: 'Receita Federal',
    url: 'https://www.gov.br/receitafederal/RSS',
    official: true,
    defaultSectors: ['Fiscal', 'Contábil'],
    generic: false
  },
  {
    name: 'Governo Federal',
    url: 'https://www.gov.br/rss.xml',
    official: true,
    defaultSectors: [],
    generic: true // feed de serviços do gov.br, não de notícias: exige bater com palavra-chave
  },
  // confirmados testando "https://www.gov.br/<pasta-raiz-do-site>/RSS" (o padrão só funciona na raiz
  // do site, não em subpastas como "/pt-br/noticias/RSS" — essas devolvem 404)
  { name: 'eSocial', url: 'https://www.gov.br/esocial/RSS', official: true, defaultSectors: ['DP'], generic: false },
  // o Ministério publica muita coisa fora do nosso radar (seminário, evento cultural...) —
  // por isso "generic: true" aqui, diferente do eSocial (que é só sobre o próprio eSocial)
  { name: 'Ministério do Trabalho', url: 'https://www.gov.br/trabalho-e-emprego/RSS', official: true, defaultSectors: [], generic: true },
  { name: 'PGFN', url: 'https://www.gov.br/pgfn/RSS', official: true, defaultSectors: ['Fiscal', 'BPO'], generic: false },
  { name: 'NFS-e Nacional', url: 'https://www.gov.br/nfse/RSS', official: true, defaultSectors: ['Fiscal'], generic: false },
  // CFC roda em WordPress: confirmado por "/feed" (RSS 2.0 padrão). O site chegou a recusar
  // pedidos repetidos em sequência rápida durante o teste — respeitar bem o intervalo mínimo de 30 min.
  { name: 'CFC', url: 'https://cfc.org.br/feed', official: true, defaultSectors: ['Contábil'], generic: false },
  // Imprensa geral (não-oficial): cobrem reforma tributária, mudanças de jornada/escala etc. antes
  // dos órgãos oficiais, mas publicam de tudo — por isso "generic: true" (só entra com palavra-chave).
  // G1 Economia foi testado e removido: cobre economia geral (Mega-Sena, juros do Fed, demissões
  // de empresas...) e gera muito ruído via palavras genéricas tipo "trabalho"/"previdencia" no resumo.
  { name: 'Agência Brasil', url: 'https://agenciabrasil.ebc.com.br/rss/ultimasnoticias/feed.xml', official: true, defaultSectors: [], generic: true },
  { name: 'Jota', url: 'https://www.jota.info/feed', official: false, defaultSectors: [], generic: true },
  { name: 'Poder360', url: 'https://www.poder360.com.br/feed/', official: false, defaultSectors: [], generic: true },
  { name: 'Congresso em Foco', url: 'https://www.congressoemfoco.com.br/feed/', official: false, defaultSectors: [], generic: true }
];

type NoticiaConfig = {
  id: string;
  sectorKeywords: Record<string, string[]>;
  alertTerms: string[];
  sourceStatus: Record<string, { lastOk?: string; lastTry?: string; failCount?: number }>;
  lastRun?: string;
};

const norm = (s: string) => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

// hash curto e estável do link, só para servir de id (evita duplicar a mesma notícia)
function linkId(link: string): string {
  let h = 0;
  for (let i = 0; i < link.length; i++) { h = (h * 31 + link.charCodeAt(i)) >>> 0; }
  return 'n_' + h.toString(36);
}

const HTML_ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

// o RSS manda título/resumo com entidade HTML (ex. "5&#215;2" pro "×" de "escala 5x2"), senão
// o painel mostra o código cru em vez do caractere
function decodeEntities(s: string): string {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&([a-z]+);/gi, (m, name) => HTML_ENTITIES[name.toLowerCase()] ?? m);
}

// extrai <item>...</item> de RSS 2.0 e de RSS 1.0/RDF (o feed da Receita Federal é RDF)
function parseItems(xml: string): { title: string; link: string; date: string; description: string }[] {
  const items: { title: string; link: string; date: string; description: string }[] = [];
  const blocks = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) || [];
  for (const block of blocks) {
    const pick = (tag: string) => {
      const m = block.match(new RegExp('<' + tag + '[^>]*>([\\s\\S]*?)</' + tag + '>', 'i'));
      return m ? decodeEntities(m[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/, '$1').trim()) : '';
    };
    const title = pick('title');
    const link = pick('link') || (block.match(/rdf:about="([^"]+)"/) || [])[1] || '';
    const date = pick('pubDate') || pick('dc:date');
    const description = pick('description');
    if (title && link) items.push({ title, link, date, description });
  }
  return items;
}

// bate a palavra-chave só como palavra/expressão inteira, não como pedaço de outra palavra —
// senão "det" (sigla do DET) casava com qualquer "detalhe", "detenção" etc. da imprensa geral
function keywordMatches(text: string, keyword: string): boolean {
  const esc = keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp('(^|[^a-z0-9])' + esc + '($|[^a-z0-9])', 'i').test(text);
}

function sectorsFor(text: string, keywords: Record<string, string[]>): string[] {
  const t = norm(text);
  const hits = Object.entries(keywords).filter(([, words]) => words.some(w => w && keywordMatches(t, norm(w)))).map(([sec]) => sec);
  return hits;
}

function isAlert(title: string, terms: string[]): boolean {
  const t = norm(title);
  return terms.some(term => term && keywordMatches(t, norm(term)));
}

Deno.serve(async () => {
  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

  const { data: cfgRow } = await supabase.from('noticias_config').select('*').eq('id', 'cfg').maybeSingle();
  const cfg: NoticiaConfig = (cfgRow?.doc as NoticiaConfig) || { id: 'cfg', sectorKeywords: {}, alertTerms: [], sourceStatus: {} };
  cfg.sourceStatus = cfg.sourceStatus || {};

  const now = new Date();
  const results: Record<string, string> = {};

  for (const src of SOURCES) {
    const status = cfg.sourceStatus[src.name] || {};
    if (status.lastTry && (now.getTime() - new Date(status.lastTry).getTime()) < MIN_INTERVAL_MIN * 60000) {
      results[src.name] = 'pulado (consultado há menos de 30 min)';
      continue;
    }
    status.lastTry = now.toISOString();
    try {
      const res = await fetch(src.url, { headers: { 'User-Agent': USER_AGENT } });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const xml = await res.text();
      const items = parseItems(xml).filter(it => {
        // o feed mistura a notícia de verdade com os anexos dela (PDF, imagem, PNCP) e com
        // intimações de contribuinte específico: essas não têm resumo (description) preenchido
        // e/ou o link aponta direto pra um arquivo, então ficam de fora do painel
        // anexo (pdf, imagem, planilha...) do site do gov.br: o link sempre termina em "/view",
        // mesmo quando o nome do arquivo não aparece limpo na URL
        if (/\/view\/?$/i.test(it.link.trim())) return false;
        if (/\.(png|jpe?g|gif|pdf|docx?|xlsx?)$/i.test(it.title.trim())) return false;
        if (!src.generic && !it.description.trim()) return false;
        return true;
      });
      let novas = 0;
      for (const it of items) {
        const text = it.title + ' ' + it.description;
        let sectors = sectorsFor(text, cfg.sectorKeywords);
        if (!sectors.length) {
          if (src.generic) continue; // feed de serviços gerais: sem palavra-chave, ignora
          sectors = src.defaultSectors.length ? src.defaultSectors : ['Geral'];
        }
        const id = linkId(it.link);
        const doc = {
          id, title: it.title, link: it.link, source: src.name, official: src.official,
          sectors, publishedAt: it.date ? new Date(it.date).toISOString() : now.toISOString(),
          collectedAt: now.toISOString(), isAlert: isAlert(it.title, cfg.alertTerms)
        };
        const { error } = await supabase.from('noticias').upsert({ id, doc, updated_at: now.toISOString() }, { onConflict: 'id', ignoreDuplicates: true });
        if (!error) novas++;
      }
      status.lastOk = now.toISOString(); status.failCount = 0;
      results[src.name] = 'ok, ' + novas + ' nova(s)';
    } catch (e) {
      status.failCount = (status.failCount || 0) + 1;
      results[src.name] = 'falhou: ' + (e as Error).message;
    }
    cfg.sourceStatus[src.name] = status;
  }

  cfg.lastRun = now.toISOString();
  await supabase.from('noticias_config').upsert({ id: 'cfg', doc: cfg, updated_at: now.toISOString() }, { onConflict: 'id' });

  return new Response(JSON.stringify(results), { headers: { 'Content-Type': 'application/json' } });
});
