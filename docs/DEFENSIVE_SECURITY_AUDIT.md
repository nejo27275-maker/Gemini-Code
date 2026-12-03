# Auditoria defensiva do Gemini-Code

## Auditor local

Execute na raiz do repositório:

```bash
npm run security:defensive
```

(Até a v0.84.0 este atalho se chamava `security:audit`, o mesmo nome do atalho de `gemini-code security audit .`; agora
cada um tem o seu: `security:audit` é o `gemini-code security audit .` e `security:defensive` é este auditor.)

Para gerar um relatório JSON:

```bash
node scripts/defensive-audit.js . --json
```

O auditor usa apenas APIs locais do Node.js. Não envia tráfego, não executa os arquivos analisados e não testa domínios externos. Ele procura padrões que merecem revisão humana, como segredos literais, `eval`, `new Function`, atribuições a `innerHTML`, execução de processos e desativação de TLS. Também examina JSON e arquivos de configuração `.env`, `.npmrc` e `.pypirc`; arquivos de lock de dependências são ignorados para evitar ruído.

Os resultados são heurísticos: podem existir falsos positivos e ausência de alertas não prova que o software é seguro. Valores com aparência explícita de placeholder são ignorados:

- **pelo começo:** `your_...`, `replace_...`, `fake_...`, `example_...`, `test_...` e, desde a v0.84.0, também em português (a língua dos testes deste projeto): `seu_...`, `troque_...`, `exemplo-...`, `ficticio-...`, `falso-...`, `teste-...`, `errado-...`;
- **por uma palavra inteira em qualquer posição** (entre `-`, `_`, `.`, `/`, `+`, `=` ou nas pontas): `ficticio`, `falso`, `fake`, `mentira`, `dummy`, `placeholder`, `exemplo`, `example`, `teste`, `errado` (e os femininos). O `test` fica só no começo: `sk_test_...` é uma chave de verdade (a do modo de teste) e continua apontada.

Uma linha que precisa ficar como está (um vetor público de documentação, por exemplo) pode levar o comentário `auditoria-defensiva: ignorar` com o motivo ao lado; ela fica de fora de todas as regras, e a marca aparece na revisão do código como qualquer outra linha. A execução de processos é classificada como revisão manual e, isoladamente, não reprova o comando.

## Ferramentas especializadas complementares

Use somente no próprio repositório ou em ambientes para os quais exista autorização:

- **Semgrep**: análise estática com regras mantidas pela comunidade e regras próprias.
- **Gitleaks**: procura credenciais acidentalmente versionadas.
- **OSV-Scanner** e **npm audit**: verificam dependências conhecidas como vulneráveis.
- **Trivy**: verifica dependências, imagens e configurações de infraestrutura.
- **OWASP ZAP Baseline**: verificações passivas em uma aplicação de teste local autorizada.
- **Nmap**: inventário de serviços apenas em máquinas e redes próprias ou com autorização explícita.

Essas ferramentas não são instaladas nem executadas automaticamente por este projeto. Revise os resultados e a documentação oficial antes de instalar ou executar qualquer uma.

## Testes do projeto

```bash
npm test
npm run lint
npm run security:defensive
npm run security:audit
npm audit
```

`npm audit` consulta o registro de pacotes e pode precisar de internet. Os demais comandos acima não exigem varredura de terceiros.

## Limites

Este conjunto é voltado à prevenção, detecção e correção. Não inclui phishing, coleta de credenciais, exploração de sistemas, negação de serviço, evasão ou varredura de alvos externos.
