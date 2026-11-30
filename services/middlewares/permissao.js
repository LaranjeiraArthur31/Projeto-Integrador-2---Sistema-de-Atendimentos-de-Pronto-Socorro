// Quem pode o quê: login obrigatório, cargos aceitos em cada rota da API e
// proteção das pastas de cada tela (recepcao, triagem, medico, painel).
import path from 'node:path';
import { dadosInvalidos, naoAutenticado, proibido } from '../utils/erros.js';
import { CARGO_POR_PASTA, PAGINA_INICIAL_POR_CARGO, PAGINA_LOGIN, PASTA_PAINEL } from '../utils/constantes.js';

export function exigirLogin(req, _res, next) {
  if (!req.usuario) return next(naoAutenticado());
  next();
}

// Ex.: permitirCargos('Recepcionista') na rota de criar atendimento.
export function permitirCargos(...cargos) {
  return (req, _res, next) => {
    if (!req.usuario) return next(naoAutenticado());
    if (!cargos.includes(req.usuario.cargo)) return next(proibido('Seu cargo não tem acesso a esta operação'));
    next();
  };
}

// Pasta pedida, já decodificada e normalizada: "/%52ecepcao/" e "/x/../recepcao/"
// viram "recepcao" e não escapam da proteção.
function pastaDoEndereco(req) {
  const normalizado = path.posix.normalize(decodeURIComponent(req.path).replace(/\\/g, '/'));
  return normalizado.split('/')[1]?.toLowerCase();
}

// Páginas das telas: sem login vai para o login; cargo errado vai para a própria tela.
export function protegerPaginas(req, res, next) {
  let pasta;
  try {
    pasta = pastaDoEndereco(req);
  } catch {
    return next(dadosInvalidos('Endereço inválido'));
  }
  const cargo = CARGO_POR_PASTA[pasta];
  if (!cargo && pasta !== PASTA_PAINEL) return next();
  if (!req.usuario) return res.redirect(PAGINA_LOGIN);
  if (cargo && req.usuario.cargo !== cargo) return res.redirect(PAGINA_INICIAL_POR_CARGO[req.usuario.cargo]);
  next();
}
