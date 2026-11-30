// GET /health: diz se o servidor está no ar e se o banco responde.
import { Router } from 'express';

export function rotasSaude(repositorio) {
  const rotas = Router();
  rotas.get('/health', async (_req, res) => {
    await repositorio.verificarConexao();
    res.json({ status: 'ok', banco: 'conectado' });
  });
  return rotas;
}
