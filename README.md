# CAS — Sistema de Ponto

Sistema web de controle de ponto para a **CAS Construtora de Armazéns e Silos**.

Site estático (HTML + CSS + JavaScript). Os dados ficam salvos no navegador
(`localStorage`) **e na nuvem no Firebase Firestore**, para o computador, o tablet
e o celular usarem a mesma base — passo a passo em **`COMO-COLOCAR-NA-NUVEM.md`**.
Sem as chaves do Firebase o app funciona normalmente, só que apenas no próprio aparelho.

## Recursos

- **Bater Ponto** — o funcionário se acha pela busca (funciona sem acento: "jose" acha "José"), toca no nome e aperta **um** botão. O sistema decide sozinho: 1º toque entrada, 2º saída para almoço, 3º volta, 4º saída. Entrada e saída gravam a hora do toque (fuso de Brasília); almoço (11:30) e volta (13:00) gravam o horário fixo, que pode ser trocado na própria tela. Mostra a confirmação, a lista dos pontos do dia e exporta em planilha (CSV) por período.
- **Menu lateral** — botão de três tracinhos fixo no canto superior esquerdo, em qualquer tela, com atalho para todas as abas.
- **Ponto do dia** — entrada, saída para almoço, retorno e saída de cada funcionário, com cálculo automático das horas.
- **Jornada de 7h por dia** (07:30–12:00 / 13:30–16:30), com seletor para 6h, 7h, 7h20 ou 8h.
- **Horas extras** em aba própria: extra manual (`2:00`, `1,5`) ou calculada pela saída real, fator 50% ou 100%, e valor em R$ por hora.
- **Folha do mês** — grade com todos os funcionários × dias, com total, saldo e extras.
- **Ciclo de folha 26 → 25** — a folha do mês fecha no dia 25 e abre no dia 26 do mês seguinte (ex.: 26/10 a 25/11). A virada é automática, e há botões para navegar entre ciclos.
- **Folha individual** — folha do **dia 1 ao dia 30** de cada funcionário, uma página A4 pronta para imprimir e assinar.
- **Seleção de funcionários** (caixinhas, marcar todos, marcar filtrados).
- **Lançar só sábados** — botão que preenche apenas os sábados do período escolhido (entrada 07:00, saída 11:30, sem almoço). Nos sábados, os botões rápidos de saída também usam 11:30 automaticamente.
- **Ordenação** por número de cadastro, nome (A–Z), função (A–Z) ou setor.
- **Ocorrências**: F falta, AT atestado, FE férias, FO folga, com observação livre.
- **Modo escuro / claro** (a impressão sai sempre em papel branco).
- **Backup**: exportar e importar os dados em `.json`.

## Como usar

1. Baixe os arquivos da pasta (ou clone o repositório).
2. Abra o `index.html` no navegador — não precisa instalar nada.
3. Para publicar, sirva a pasta em qualquer hospedagem de site estático
   (GitHub Pages, por exemplo: Settings → Pages → Deploy from branch → `main` / root).

## Arquivos

| Arquivo | Conteúdo |
|---|---|
| `index.html` | Estrutura da página e as abas |
| `estilo.css` | Estilos, tema claro/escuro e regras de impressão A4 |
| `app.js` | Toda a lógica: lançamentos, cálculos, folhas, impressão |
| `firebase-config.js` | **suas chaves** do Firebase (é o único arquivo que você edita) |
| `nuvem.js` | sincronização com o Firestore (salvar, baixar, tempo real) |
| `firestore.rules` | regras de segurança para colar no console do Firebase |
| `funcionarios.js` | Lista inicial dos 38 funcionários (nome e função) |
| `logo-cas.png` | Logo da empresa |

## Usar no tablet ou celular

O sistema é responsivo: funciona em computador, **tablet** (iPad ou Android) e celular.

1. Abra o endereço publicado no navegador do tablet (Chrome, Safari ou Edge).
2. Toque em **"Adicionar à tela de início"** (ou "Instalar aplicativo") para abrir como um app, em tela cheia.
3. Os botões e campos têm tamanho de toque, e as tabelas rolam na horizontal sem quebrar.
4. Depois do primeiro acesso ele funciona **sem internet** (service worker guarda os arquivos).
5. Os dados ficam salvos no navegador do aparelho — para levar de um aparelho a outro, use **Exportar/Importar** (ou **Baixar/Carregar lista** para os funcionários).

## Observações

- Os dados ficam **no navegador de cada computador**. Para levar de um para outro, use **Exportar** e depois **Importar**.
- A impressão da folha individual é sempre em **uma única página A4**.
