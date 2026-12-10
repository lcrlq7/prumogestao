# Painel de Notícias — fontes testadas (10/12/2026)

Resultado do primeiro item do checklist da especificação ("Testar o RSS de cada fonte da seção 2 e
anotar o endereço que funcionou"). Testado com o cabeçalho `User-Agent: Painel interno Consultec`.

## RSS confirmado (já estão no motor, `modelos/noticias-coletar-edge-function.ts`)

| Fonte | Endereço que funcionou | Setores |
|---|---|---|
| Receita Federal | `https://www.gov.br/receitafederal/RSS` | Fiscal, Contábil |
| Governo Federal (geral) | `https://www.gov.br/rss.xml` | — (só entra se bater palavra-chave; é feed de serviços, não de notícias) |
| eSocial | `https://www.gov.br/esocial/RSS` | DP |
| Ministério do Trabalho | `https://www.gov.br/trabalho-e-emprego/RSS` | DP |
| PGFN | `https://www.gov.br/pgfn/RSS` | Fiscal, BPO |
| NFS-e Nacional | `https://www.gov.br/nfse/RSS` | Fiscal |
| CFC | `https://cfc.org.br/feed` | Contábil |

Achado importante: no gov.br, o `/RSS` só funciona colado na raiz do site (ex. `gov.br/esocial/RSS`),
não em subpastas como `gov.br/esocial/pt-br/noticias/RSS` (essas devolvem 404). O CFC também chegou a
recusar pedidos repetidos em sequência rápida durante o teste — mais um motivo para respeitar bem o
intervalo mínimo de 30 minutos entre consultas à mesma fonte.

## Imprensa geral (RSS confirmado, sempre com filtro de palavra-chave de setor)

Essas não são fontes oficiais do escritório — publicam de tudo, não só assunto contábil/fiscal — por
isso entram como `generic: true` no motor: só viram notícia no painel quando o texto bate com alguma
palavra-chave de setor (igual já era feito com o feed geral do gov.br).

| Fonte | Endereço que funcionou | Observação |
|---|---|---|
| Agência Brasil | `https://agenciabrasil.ebc.com.br/rss/ultimasnoticias/feed.xml` | Agência de notícias oficial (EBC) |
| Jota | `https://www.jota.info/feed` | Site especializado em direito/tributário — boa cobertura de reforma tributária |
| Poder360 | `https://www.poder360.com.br/feed/` | Cobertura de política e economia |
| Congresso em Foco | `https://www.congressoemfoco.com.br/feed/` | Cobertura de Congresso/política — cuidado: o domínio certo é `congressoemfoco.com.br`, sem o `.uol` |

**Removido depois de testar:** G1 Economia (`https://g1.globo.com/rss/g1/economia/`) — feed confirmado e
sem restrição de uso, mas cobre economia geral (Mega-Sena, juros do Fed nos EUA, demissões de empresas
privadas...), e produz muito ruído: notícias sem nenhuma relação com o escritório entram só porque o
resumo menciona de passagem "trabalho" ou "previdência".

Descartado: o feed de busca por palavra-chave do Google Notícias (`news.google.com/rss/search?q=...`)
funciona, mas o próprio aviso de direitos autorais do feed restringe o uso a "leitor de RSS pessoal,
sem fins comerciais" — não serve pra um painel interno de empresa. "The News" não tem RSS público
(conteúdo de newsletter fechada).

## Sem RSS confirmado — vão precisar de leitura de página (HTML), como a especificação já previa

| Fonte | O que foi tentado | Observação |
|---|---|---|
| Portal Contábeis | `/rss/noticias.xml` | 404; e empresa privada — conferir termos de uso antes |
| LegisWeb | `/rss` | 404; empresa privada — conferir termos de uso antes |
| COAD | `/rss` | 404; conteúdo pago — pedir autorização/feed oficial se a Consultec for assinante |
| Portal da NF-e | `/RSS` | 404; precisa ler os avisos/Notas Técnicas da página |
| SPED | `/RSS` | 404; precisa ler a página inicial |
| Simples Nacional | `/RSS` | 404; precisa ler a página inicial |
| SEFAZ-RJ | `/RSS` | Respondeu, mas não é feed de notícias (aviso de telecom) |
| JUCERJA | `/RSS` | 404; precisa ler os avisos da página |
| FGTS Digital | pasta do serviço | Erro de autorização; parece não ter feed próprio |

## Não deu pra testar agora

| Fonte | Motivo |
|---|---|
| Receita, Reforma Tributária do Consumo | Preciso localizar o endereço exato da pasta dentro do site da Receita primeiro |
| DREI | Site "empresas-e-negocios" estava em manutenção no momento do teste — tentar de novo depois |

**Próximo passo:** depois que a diretoria confirmar os termos de uso de Contábeis/LegisWeb/COAD, o
trabalho que falta é escrever a leitura de HTML (sem RSS) fonte por fonte da segunda tabela acima.
