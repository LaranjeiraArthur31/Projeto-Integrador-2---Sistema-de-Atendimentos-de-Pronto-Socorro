// Sessão de login: guarda em memória qual profissional é dono de cada cookie.
// carregarUsuario roda em toda requisição e coloca o profissional em req.usuario.
import { randomBytes } from 'node:crypto';
import { PAGINA_INICIAL_POR_CARGO } from '../utils/constantes.js';

const NOME_COOKIE = 'ps_session';
const DURACAO_MS = 8 * 60 * 60 * 1000; // um plantão

export function criarSessoes(repositorio) {
  const sessoes = new Map();

  function apagarVencidas() {
    const agora = Date.now();
    for (const [token, sessao] of sessoes) if (sessao.expira <= agora) sessoes.delete(token);
  }

  function lerToken(req) {
    return req.headers.cookie?.split(';').map((parte) => parte.trim())
      .find((parte) => parte.startsWith(`${NOME_COOKIE}=`))?.slice(NOME_COOKIE.length + 1);
  }

  // httpOnly: o JavaScript da página não lê o cookie; sameSite strict: o navegador
  // não o envia em requisições iniciadas por outro site.
  const opcoesCookie = (req) => ({ httpOnly: true, sameSite: 'strict', secure: req.secure, path: '/' });

  // O profissional é buscado de novo a cada requisição: se for desativado ou mudar
  // de cargo, perde o acesso na hora, sem esperar a sessão expirar.
  async function carregarUsuario(req, _res, next) {
    try {
      apagarVencidas();
      const token = lerToken(req);
      const sessao = sessoes.get(token);
      if (sessao) {
        const usuario = await repositorio.buscarProfissionalPorId(sessao.idProfissional);
        if (usuario?.ativo && Object.hasOwn(PAGINA_INICIAL_POR_CARGO, usuario.cargo)) req.usuario = usuario;
        else sessoes.delete(token);
      }
      next();
    } catch (erro) {
      next(erro);
    }
  }

  // Token novo a cada login (o antigo é descartado), gerado com 32 bytes aleatórios.
  function iniciarSessao(req, res, usuario) {
    apagarVencidas();
    sessoes.delete(lerToken(req));
    const token = randomBytes(32).toString('hex');
    sessoes.set(token, { idProfissional: usuario.id_profissional, expira: Date.now() + DURACAO_MS });
    res.cookie(NOME_COOKIE, token, { ...opcoesCookie(req), maxAge: DURACAO_MS });
  }

  function encerrarSessao(req, res) {
    sessoes.delete(lerToken(req));
    res.clearCookie(NOME_COOKIE, opcoesCookie(req));
  }

  return { carregarUsuario, iniciarSessao, encerrarSessao };
}
