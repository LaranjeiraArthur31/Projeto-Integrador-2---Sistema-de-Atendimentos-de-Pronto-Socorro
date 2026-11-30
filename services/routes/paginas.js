// Entrega as telas (pasta web/) e manda o "/" para a tela certa de quem está logado.
import express, { Router } from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { protegerPaginas } from '../middlewares/permissao.js';
import { PAGINA_INICIAL_POR_CARGO, PAGINA_LOGIN } from '../utils/constantes.js';

const PASTA_WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../web');

export function rotasPaginas() {
  const rotas = Router();
  rotas.get('/', (req, res) => res.redirect(req.usuario ? PAGINA_INICIAL_POR_CARGO[req.usuario.cargo] : PAGINA_LOGIN));
  // A proteção vem antes do static: sem ela, qualquer um baixaria as telas.
  rotas.use(protegerPaginas);
  rotas.use(express.static(PASTA_WEB));
  return rotas;
}
