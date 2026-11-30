// Cabeçalhos de segurança e bloqueio de requisições vindas de outro site.
import { proibido } from '../utils/erros.js';

const METODOS_SEM_EFEITO = ['GET', 'HEAD', 'OPTIONS'];

export function cabecalhosSeguranca(_req, res, next) {
  res.set('Cache-Control', 'no-store'); // dados de paciente não ficam em cache
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('Referrer-Policy', 'same-origin');
  next();
}

// Outro site não pode fazer POST/PUT/DELETE usando o cookie de quem está logado:
// se o navegador informou a origem, ela tem que ser este mesmo servidor.
export function conferirOrigem(req, _res, next) {
  const origem = req.headers.origin;
  if (!METODOS_SEM_EFEITO.includes(req.method) && origem && origem !== `${req.protocol}://${req.get('host')}`) {
    return next(proibido('Origem da requisição não permitida'));
  }
  next();
}
