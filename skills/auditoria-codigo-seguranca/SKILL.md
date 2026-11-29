---
name: auditoria-codigo-seguranca
description: Revisa código em busca de bugs reproduzíveis, riscos de segurança, exposição de segredos e falhas de testes, priorizando evidências e correções.
version: 1.0.0
---

# Skill: Auditoria de código e segurança

## Quando utilizar

Use quando a pessoa pedir revisão de código, análise de segurança, procura de bugs, preparação para lançamento ou avaliação de alterações.

## Procedimento

1. Determine o escopo e leia os arquivos relevantes, configurações e testes.
2. Execute apenas verificações permitidas pelo perfil e pelas confirmações da sessão.
3. Se disponível, use `gemini-code security scan .` como verificação heurística adicional.
4. Procure problemas concretos: validação insuficiente, permissões excessivas, comandos perigosos, caminhos inseguros, tratamento incorreto de erros, dependências vulneráveis e segredos expostos.
5. Para cada achado, registre arquivo, trecho/linha quando possível, impacto, condição para reproduzir e correção sugerida.
6. Separe achados confirmados, suspeitas que precisam de validação e falsos positivos prováveis.
7. Rode testes relevantes após correções e relate exatamente o que foi executado.

## Prioridade

- Crítica: risco imediato de exposição de dados ou comprometimento grave.
- Alta: falha explorável com impacto importante.
- Média: bug ou risco com condições específicas.
- Baixa: robustez, manutenção ou melhoria preventiva.

## Limites

O scanner embutido é heurístico e pode falhar ou gerar falsos positivos. Não declare o projeto seguro, livre de vulnerabilidades ou pronto para produção com base em uma varredura. Não tente explorar sistemas de terceiros; limite os testes ao código e ambientes autorizados.
