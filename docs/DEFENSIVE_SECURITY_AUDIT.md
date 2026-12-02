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

Os resultados são heurísticos: podem existir falsos positivos e ausência de alertas não prova que o software é seguro. Valores com aparência explícita de placeholder (por exemplo, `your_...`, `replace_...`, `fake_...` ou `example_...`) são ignorados. A execução de processos é classificada como revisão manual e, isoladamente, não reprova o comando.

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
