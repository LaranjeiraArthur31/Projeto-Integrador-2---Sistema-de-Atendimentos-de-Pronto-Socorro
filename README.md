# Sistema de Atendimentos de Pronto Socorro

Projeto Integrador 2 da PUC-Campinas. É um sistema web que acompanha o paciente dentro do pronto-socorro: ele é cadastrado na recepção, passa pela triagem (Protocolo de Manchester), aparece no painel de chamada e é atendido pelo médico.

## Integrantes

* Arthur Lopes Laranjeiras
* Gabriel Henrique Rocha
* Igor Mastrangelo Domingos
* Jorge Rodrigues dos Santos Neto
* Maximus Daniel Nascimento


## O que precisa ter instalado

- [Node.js](https://nodejs.org/) 20 ou mais novo
- [PostgreSQL](https://www.postgresql.org/download/) 14 ou mais novo (guarde a senha do usuário `postgres`)

Não precisa criar o banco na mão. O próprio projeto cria.

## Como rodar

Baixe o projeto (git clone ou Download ZIP no GitHub) e abra um terminal na pasta dele.

Crie o arquivo de configuração a partir do exemplo:

```
copy .env.example .env
```

(no Linux/macOS é `cp` em vez de `copy`)

Abra o `.env` e coloque a senha do PostgreSQL em `DB_PASSWORD`. Se o seu PostgreSQL não usa a porta 5432, ajuste também o `DB_PORT`.

Depois:

```
npm install
npm run setup
npm start
```

O `npm run setup` cria o banco, as tabelas e alguns dados de exemplo. Pode rodar de novo sem problema, ele não duplica nada.

No banco, Médico e Enfermeiro precisam ter o registro no conselho (CRM ou COREN). O mesmo registro não pode se repetir dentro do mesmo cargo, e ele é gravado sem espaços e em maiúsculas. A Recepção não precisa de registro.

Agora é só abrir <http://127.0.0.1:3000> no navegador.

## Usuários para teste

Todos com a senha `123456`:

- Recepção: `recepcao@hospital.com`
- Enfermagem: `enfermagem@hospital.com`
- Médico: `medico@hospital.com`

Também dá para criar uma conta nova pela tela de login.

## Se der algum problema

- **Porta 3000 em uso:** mude o `PORT` no `.env` (por exemplo, 3001).
- **Senha do PostgreSQL recusada:** confira `DB_USER` e `DB_PASSWORD` no `.env`.
- **Banco desligado ou em outra porta:** veja se o serviço do PostgreSQL está rodando e se o `DB_PORT` está certo.
- **Banco ou tabelas não existem:** rode `npm run setup`.
- **Setup avisa que há Médico/Enfermeiro sem registro no conselho:** preencha o CRM/COREN dos profissionais listados e rode `npm run setup` de novo.
- **PowerShell diz que a execução de scripts está desabilitada:** use `npm.cmd` no lugar de `npm`, ou rode pelo Prompt de Comando.

## Testes

```
npm test
```

Sem configurar nada, só rodam os testes que não usam banco. Para rodar todos, diga onde está o PostgreSQL (exemplo no PowerShell):

```
$env:API_TEST_DB_PORT = "5432"
$env:API_TEST_DB_PASSWORD = "sua_senha"
npm test
```

Os testes usam um banco separado (`api_schema_test`), então os dados do sistema não são afetados. Os testes marcados como "todo" são melhorias que ainda não foram feitas.

No Git Bash/Linux: `API_TEST_DB_PORT=5432 API_TEST_DB_PASSWORD=sua_senha npm test`.

## Organização das pastas

```
database/            schema.sql (tabelas e restrições) e insert.sql (dados de exemplo)
scripts/             setup.js (npm run setup)
services/
  server.js          liga o servidor (lê o .env e conecta no banco)
  app.js             monta o Express: a ordem dos middlewares e das rotas
  routes/            recebem a requisição e respondem (saude, auth, atendimentos, paginas)
  repositories/      únicos arquivos que falam com o banco (SQL e transações)
  middlewares/       sessão, permissão, segurança, limite de tentativas e erros
  utils/             validações, regras do fluxo, senha, constantes e configuração do banco
web/
  comum/             comum.css e comum.js (sessão, chamadas à API, utilitários)
  auth/              login.html, cadastro.html, auth.css, auth.js
  recepcao/          recepcao.html, recepcao.css, recepcao.js
  triagem/           triagem.html, triagem.css, triagem.js
  medico/            medico.html, medico.css, medico.js
  painel/            painel.html, painel.css, painel.js
tests/               testes automatizados (node --test)
```

Nas telas não há `<script>`, `<style>` nem `onclick` dentro do HTML: cada tela carrega `comum/comum.js` e depois o próprio `.js`.

## Onde fica cada parte (exemplo: gerar um atendimento)

| O quê | Onde |
|---|---|
| Botão "Gerar Atendimento" | `web/recepcao/recepcao.html` (`id="rec-submit"`, dentro de `form-recepcao`) |
| Quem trata o envio do formulário | `web/recepcao/recepcao.js`, função `enviarFormulario` (chama `preventDefault` e depois a API) |
| Onde o `fetch` é feito | `web/comum/comum.js`, função `apiRequest` (único `fetch` das telas logadas); `apiCriarAtendimento` faz `POST /atendimentos` |
| Demais chamadas | `apiAlterarPaciente`, `apiRegistrarTriagem`, `apiRegistrarConsulta` (`PUT /atendimentos/:codigo`), `apiCancelarAtendimento` (`DELETE /atendimentos/:codigo`), `apiListarAtendimentos` (`GET /atendimentos`), `apiMe` (`GET /auth/me`), `apiLogout` (`POST /auth/logout`) |
| Login e cadastro | `web/auth/auth.js` faz `POST /auth/login` e `POST /auth/cadastro` |
| Arquivo do servidor que recebe a rota | `/atendimentos` em `services/routes/atendimentos.js`; `/auth/*` em `services/routes/auth.js`; `/health` em `services/routes/saude.js`; páginas em `services/routes/paginas.js` |
| Quem fala com o banco | `services/repositories/` (`atendimentoRepository.js`, `pacienteRepository.js`, `profissionalRepository.js`); transação em `transacao.js` (`emTransacao`) |
| Sessão (cookie e usuário logado) | `services/middlewares/sessao.js` |
| Permissão por cargo | `services/middlewares/permissao.js` (`exigirLogin`, `permitirCargos`, `protegerPaginas`) |
| Validações dos dados | `services/utils/validacoes.js`; regras do fluxo (recepção → triagem → médico) em `services/utils/regrasAtendimento.js` |
| Tratamento de erros | `services/middlewares/erros.js` (todo erro vira `{ "erro": "mensagem" }` com o status certo) |
| Restrições do banco | `database/schema.sql` (UNIQUE de CPF/e-mail/número, CHECK de sexo/cargo/status/Manchester, registro no conselho obrigatório, chaves estrangeiras com `ON DELETE RESTRICT`) |

O `id_profissional` gravado em cada etapa sai sempre da sessão no servidor, nunca do formulário.
