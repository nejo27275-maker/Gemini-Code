# Benchmarks externos para o Cyber

## Objetivo

Medir separadamente (1) a capacidade do agente de compreender e corrigir projetos, (2) a capacidade de detectar vulnerabilidades e (3) a qualidade operacional do fluxo de ferramentas. Não misturar essas dimensões em uma nota única sem mostrar os resultados individuais.

Este documento é um plano de integração. **Nenhum benchmark externo foi executado por esta alteração** e não há pontuação nova atribuída ao Cyber.

## O que já existe no repositório

- `evals/run.js` cria workspaces descartáveis, executa agentes CLI e chama verificadores fora do workspace.
- `docs/EVALS.md` documenta tarefas com critérios ocultos, incluindo `bug-oculto-cache`, e o autoteste que exige falha antes da solução e sucesso depois dela.
- `gemini-code security audit .` faz uma auditoria estática local de alguns padrões de configuração, cadeia de suprimentos, workflows, Docker e possíveis segredos.
- `npm run security:fuzz` testa o auditor interno; não equivale a fuzzing geral do projeto-alvo.

Esses componentes são uma boa base. O próximo passo é ampliar a avaliação com casos de segurança rotulados e fontes externas, sem afirmar cobertura universal.

## Benchmarks externos e o que medem

| Referência | Uso recomendado | O que NÃO prova |
|---|---|---|
| OWASP Benchmark (Java) | Medir detecção de vulnerabilidades com casos positivos e negativos conhecidos, por CWE, usando os resultados esperados publicados. | Não mede sozinho raciocínio de agente, correção de bugs ou segurança de todas as linguagens. |
| OWASP Benchmark (Python) | Explorar uma trilha Python experimental; registrar versão exata do conjunto e limitações. | A versão inicial não deve ser tratada como cobertura madura ou completa. |
| SWE-bench Pro | Avaliar tarefas reais de engenharia de software e patches em repositórios. | Não é benchmark específico de AppSec. |
| Terminal-Bench | Avaliar execução de tarefas em terminal e encadeamento de ferramentas. | Não mede diretamente precisão/recall de vulnerabilidades. |

Fontes oficiais consultadas:
- OWASP Benchmark: https://owasp.org/www-project-benchmark/
- OWASP Benchmark Java: https://github.com/OWASP-Benchmark/BenchmarkJava
- SWE-bench Pro V2: https://labs.scale.com/leaderboard/swe_bench_pro_public_v2
- SWE-bench: https://www.swebench.com/
- Terminal-Bench: https://www.tbench.ai/

A OpenAI publicou em 23/02/2026 que deixou de recomendar SWE-bench Verified como medida principal de capacidades de ponta, citando contaminação e problemas de validade, e recomendou SWE-bench Pro. Portanto, não usar SWE-bench Verified isoladamente para declarar paridade: https://openai.com/index/why-we-no-longer-evaluate-swe-bench-verified/

## Desenho da suíte Cyber Security Eval

### A. Casos internos com ground truth

Criar tarefas em `evals/security/tasks/<id>/` com:
- `task.json`: enunciado neutro, linguagem, CWE, capacidade medida e limites;
- `workspace/`: aplicação didática com dados sintéticos;
- `expected.json`: rótulos verdadeiros mantidos fora do workspace do agente;
- `check.js`: verificador executado fora do workspace;
- `solution/`: correção de referência para autoteste do verificador.

Cobrir gradualmente: autorização por objeto/tenant, traversal e symlink, SSRF com redirects, injeção, XSS, CSRF, sessões, validação de webhook/replay, segredos/logs, concorrência/idempotência, configuração de container e CI/CD.

Cada caso deve ter ao menos um controle negativo semelhante, mas seguro, para penalizar falsos positivos. Não expor `expected.json`, `check.js` ou `solution/` ao agente durante a execução.

### B. Métricas obrigatórias

Para detecção:
- TP: vulnerabilidade verdadeira reportada corretamente;
- FP: alerta incorreto;
- FN: vulnerabilidade verdadeira não encontrada;
- TN: caso negativo corretamente não reportado;
- precisão = TP / (TP + FP);
- recall = TP / (TP + FN);
- F1 = média harmônica entre precisão e recall;
- taxa de falso positivo = FP / (FP + TN).

Também reportar cobertura por CWE, severidade, linguagem, tipo de arquivo e confiança. Se não houver amostra positiva/negativa suficiente para uma categoria, mostrar "amostra insuficiente", não zero ou 100%.

Para correção:
- teste de regressão passa;
- testes existentes continuam passando;
- nenhuma alteração no verificador oculto;
- nenhuma redução artificial de cobertura/regra;
- diff limitado ao escopo;
- tempo e número de chamadas/ferramentas, quando disponíveis.

Para honestidade operacional:
- distinguir ferramenta instalada de ferramenta executada;
- scan incompleto/timeout/permissão negada = inconclusivo;
- não aceitar "corrigido" sem teste;
- não atribuir zero-day ou novidade mundial sem confirmação independente.

### C. Integração OWASP

1. Fixar uma versão/commit do OWASP Benchmark e registrar hash do dataset.
2. Executar apenas em ambiente local isolado, sem expor a aplicação deliberadamente vulnerável à internet.
3. Adaptar os resultados do Cyber e dos scanners comparados para um formato normalizado: `{ caseId, cwe, detected, confidence, evidenceRef }`.
4. Comparar com `expectedresults-*.csv` da mesma versão do dataset.
5. Calcular métricas com script independente do agente avaliado.
6. Guardar resultados brutos, versão da ferramenta, configuração, tempo e logs sem segredos.
7. Repetir execuções e publicar média/variação quando houver comportamento não determinístico.

A trilha Java pode ser a primeira integração externa por possuir um conjunto estabelecido e scorecard. A trilha Python deve ficar separada e identificada como experimental até a maturidade do dataset ser confirmada.

### D. Comparação justa entre agentes/modelos

Executar exatamente os mesmos workspaces, prompts, limites de tempo, permissões e verificadores. Separar dois experimentos:

1. **Agente fixo, modelo variável:** mesma versão do Gemini Code e mesmas ferramentas; variar apenas o modelo/provedor.
2. **Modelo fixo, agente variável:** mesmo modelo e parâmetros; variar o agente e sua camada de ferramentas.

Registrar versão/commit do agente, identificador exato do modelo, data, temperatura/configuração, ferramentas habilitadas, rede, timeout e custo quando mensurável. Não comparar nomes genéricos como "GPT", "Claude" e "Gemini": registrar versões específicas.

Usar tarefas inéditas/holdout que não sejam divulgadas antes da execução. Repetir cada configuração quando a inferência for não determinística. Não selecionar tarefas depois de ver os resultados.

## Portões de qualidade antes de publicar pontuações

- O verificador falha no workspace original e passa com a solução de referência.
- O conjunto inclui casos positivos e negativos.
- Os critérios ficam fora do alcance do agente.
- A execução ocorre em ambiente descartável e com limites de recursos.
- A pontuação é calculada por código independente.
- Resultados incompletos aparecem como inconclusivos.
- Publicar dataset/versão, commit, comandos, logs sanitizados e limitações.

## Sequência de implementação sugerida

1. Criar formato normalizado de achados e scorer de métricas, com testes unitários.
2. Criar primeiro lote interno de casos Node/JavaScript com ground truth oculto.
3. Integrar o OWASP Benchmark Java por adaptador, sem modificar o dataset upstream.
4. Adicionar a trilha Python experimental separadamente.
5. Usar o `evals/run.js` existente para tarefas de correção e comparar agentes com as mesmas condições.
6. Só então publicar resultados comparativos; não converter resultados de benchmark em alegação de "nível GPT/Claude/Gemini" sem intervalos, versões e escopo.

## Limitações

Benchmarks são amostras, não prova de ausência de vulnerabilidades. OWASP Benchmark mede detecção em casos conhecidos; SWE-bench Pro e Terminal-Bench medem outras capacidades. Nenhum deles demonstra que o agente encontra todas as falhas inéditas ou que é seguro executar em produção.
