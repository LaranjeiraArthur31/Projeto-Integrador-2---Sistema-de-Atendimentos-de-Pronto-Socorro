// Rotas de conta: cadastro, login, logout e "quem sou eu" (/auth/me).
// Cadastro e login ficam antes de carregarUsuario; logout e me, depois (ver app.js).
import { Router } from 'express';
import { naoAutenticado, ErroHttp } from '../utils/erros.js';
import { PAGINA_INICIAL_POR_CARGO } from '../utils/constantes.js';
import { validarCadastroProfissional } from '../utils/validacoes.js';

export function rotasEntrada(repositorio, sessoes, limitarTentativas) {
  const rotas = Router();

  rotas.post('/auth/cadastro', limitarTentativas, async (req, res) => {
    const dados = await repositorio.cadastrarProfissional(validarCadastroProfissional(req.body));
    res.status(201).json({ dados });
  });

  rotas.post('/auth/login', limitarTentativas, async (req, res) => {
    const usuario = await repositorio.autenticar(req.body?.email, req.body?.senha);
    if (!usuario) throw new ErroHttp(401, 'Email ou senha inválidos, ou profissional inativo');
    sessoes.iniciarSessao(req, res, usuario);
    res.json({ dados: usuario, destino: PAGINA_INICIAL_POR_CARGO[usuario.cargo] });
  });

  return rotas;
}

export function rotasSessao(sessoes) {
  const rotas = Router();

  rotas.post('/auth/logout', (req, res) => {
    sessoes.encerrarSessao(req, res);
    res.status(204).end();
  });

  // As telas chamam ao abrir, para saber quem está logado.
  rotas.get('/auth/me', (req, res) => {
    if (!req.usuario) throw naoAutenticado();
    res.json({ dados: req.usuario, destino: PAGINA_INICIAL_POR_CARGO[req.usuario.cargo] });
  });

  return rotas;
}
