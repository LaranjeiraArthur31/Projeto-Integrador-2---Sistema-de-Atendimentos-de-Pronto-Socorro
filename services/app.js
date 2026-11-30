// Monta o servidor Express. A ordem dos app.use importa: cada requisição passa
// por eles de cima para baixo até alguma rota responder.
import express from 'express';
import { cabecalhosSeguranca, conferirOrigem } from './middlewares/seguranca.js';
import { criarSessoes } from './middlewares/sessao.js';
import { criarLimiteTentativas } from './middlewares/limiteTentativas.js';
import { tratarErros } from './middlewares/erros.js';
import { rotasSaude } from './routes/saude.js';
import { rotasEntrada, rotasSessao } from './routes/auth.js';
import { rotasAtendimentos } from './routes/atendimentos.js';
import { rotasPaginas } from './routes/paginas.js';

export function createApp(repositorio) {
  const app = express();
  const sessoes = criarSessoes(repositorio);
  app.disable('x-powered-by');

  app.use(express.json({ limit: '1mb' }));
  app.use(cabecalhosSeguranca);
  app.use(conferirOrigem);
  app.use(rotasSaude(repositorio));
  // Login e cadastro não dependem de sessão; o resto precisa saber quem está logado.
  app.use(rotasEntrada(repositorio, sessoes, criarLimiteTentativas()));
  app.use(sessoes.carregarUsuario);
  app.use(rotasSessao(sessoes));
  app.use('/atendimentos', rotasAtendimentos(repositorio));
  app.use(rotasPaginas());
  app.use(tratarErros); // sempre por último

  return app;
}

export default createApp;
