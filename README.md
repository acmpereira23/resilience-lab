# Resilience Lab

Laboratório interativo em português sobre Timeout, Retry, Circuit Breaker,
Fallback, Backpressure e Isolamento. Feito com HTML, CSS e JavaScript puro,
sem instalação de dependências ou etapa de build.

## Executar

Abra `index.html` no navegador. Se preferir um servidor local e tiver Python:

```sh
python -m http.server 8000
```

Acesse `http://localhost:8000`. As fontes do Google precisam de internet;
sem conexão, o navegador usa as fontes alternativas definidas no CSS.

## Experimentos

- **Timeout:** limite quatro conexões e compare latência com prazo de espera.
- **Retry:** compare espera fixa, exponencial e full jitter, inclusive com 12 clientes.
  O histograma usa intervalos de 200 ms e amplia o eixo para tentativas após oito segundos.
- **Circuit Breaker:** compare estados fechado, aberto e semi-aberto.
  A latência no serviço considera apenas chamadas concluídas na dependência;
  o tempo do cliente também inclui recusas imediatas, simuladas com 0 ms.
  Uma média menor do cliente não comprova recuperação do serviço.
  Zerar ou alterar a ativação descarta a execução anterior e suas chamadas pendentes.
- **Fallback:** compare cache, conteúdo padrão e ocultação de conteúdo.
  O cache é local à demonstração e desaparece ao navegar ou recarregar.
- **Backpressure:** compare fila ilimitada, descarte de novos, descarte de antigos
  e pausa do produtor. Mudar capacidade ou estratégia inicia um experimento novo,
  zerando fila, métricas e histórico; mudar taxas preserva a execução.
- **Isolamento:** compare dez vagas compartilhadas com dois pools de cinco vagas.

## Limites

Serviços, conexões, threads, falhas e tempos são simulados no navegador.
Não são benchmarks ou implementações para produção. O timeout representa o
fim da espera do cliente, sem garantir cancelamento remoto. Os resultados
dependem dos parâmetros, da aleatoriedade e do agendamento de timers do navegador.
Retry em operações reais também exige avaliar idempotência e quais erros são transitórios.

## Verificar

Com Node.js 20 ou superior, sem instalar pacotes:

```sh
node --test tests/resilience.test.cjs
```

Os testes exercitam as seis demonstrações com DOM mínimo e relógio controlado,
incluindo limite e liberação de conexões, recusas do breaker, reinício com chamadas
pendentes, tentativas tardias, mudanças de capacidade/estratégia, cache e conteúdo
alternativo, além da proteção do serviço saudável por isolamento. Também verificam
os arquivos referenciados no HTML e o registro das seis demos.
Não substituem inspeção visual no navegador.

## Organização

`js/core.js` fornece elementos, controles, logs e escopos de timers.
`js/app.js` monta a demonstração selecionada pelo hash e libera o escopo anterior.
Cada arquivo em `js/demos/` registra uma demonstração em `window.Demos`.
