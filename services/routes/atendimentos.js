// Rotas /atendimentos: só recebem a requisição, chamam o repositório e respondem.
// O id do profissional sempre sai da sessão (req.usuario), nunca do corpo.
import { Router } from 'express';
import { naoEncontrado } from '../utils/erros.js';
import { dadosPermitidosPorCargo } from '../utils/validacoes.js';
import { exigirLogin, permitirCargos } from '../middlewares/permissao.js';

const NAO_ENCONTRADO = 'Atendimento não encontrado';

export function rotasAtendimentos(repositorio) {
  const rotas = Router();
  rotas.use(exigirLogin);

  // Quem grava cada parte do atendimento com o PUT, conforme o cargo logado.
  const alteracaoPorCargo = {
    Recepcionista: (codigo, dados) => repositorio.alterarPaciente(codigo, dados),
    Enfermeiro: (codigo, dados, idProfissional) => repositorio.registrarTriagem(codigo, dados, idProfissional),
    Medico: (codigo, dados, idProfissional) => repositorio.registrarConsulta(codigo, dados, idProfissional)
  };

  rotas.get('/', async (_req, res) => {
    res.json({ dados: await repositorio.listarAtendimentos() });
  });

  rotas.get('/:codigo', async (req, res) => {
    const dados = await repositorio.buscarAtendimento(req.params.codigo);
    if (!dados) throw naoEncontrado(NAO_ENCONTRADO);
    res.json({ dados });
  });

  rotas.post('/', permitirCargos('Recepcionista'), async (req, res) => {
    const dados = dadosPermitidosPorCargo(req.body, req.usuario.cargo);
    res.status(201).json({ dados: await repositorio.criarAtendimento(dados, req.usuario.id_profissional) });
  });

  rotas.put('/:codigo', async (req, res) => {
    const { cargo, id_profissional: idProfissional } = req.usuario;
    const dados = dadosPermitidosPorCargo(req.body, cargo);
    res.json({ dados: await alteracaoPorCargo[cargo](req.params.codigo, dados, idProfissional) });
  });

  rotas.delete('/:codigo', permitirCargos('Recepcionista'), async (req, res) => {
    const cancelado = await repositorio.cancelarAtendimento(req.params.codigo);
    if (!cancelado) throw naoEncontrado(NAO_ENCONTRADO);
    res.status(204).end();
  });

  return rotas;
}
