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
