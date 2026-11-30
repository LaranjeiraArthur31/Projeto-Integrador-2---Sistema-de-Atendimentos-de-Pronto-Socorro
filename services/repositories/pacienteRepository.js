// Acesso à tabela paciente. Só é chamado de dentro das transações do atendimento.

// Upsert pelo CPF: se o paciente já veio antes, atualiza os dados dele em vez de
// criar outro cadastro (o CPF é UNIQUE no banco). Devolve o id_paciente.
export async function salvarPacientePorCpf(cliente, paciente) {
  const colunas = Object.keys(paciente);
  const { rows } = await cliente.query(`
    INSERT INTO paciente (${colunas.join(', ')})
    VALUES (${colunas.map((_, i) => `$${i + 1}`).join(', ')})
    ON CONFLICT (cpf) DO UPDATE SET
      ${colunas.filter((coluna) => coluna !== 'cpf').map((coluna) => `${coluna} = EXCLUDED.${coluna}`).join(', ')}
    RETURNING id_paciente
  `, Object.values(paciente));
  return rows[0].id_paciente;
}

// Correção feita pela recepção: altera o cadastro já ligado ao atendimento, inclusive o CPF.
// Se o novo CPF for de outro paciente, o UNIQUE do banco recusa a gravação.
export async function atualizarPaciente(cliente, idPaciente, paciente) {
  const colunas = Object.keys(paciente);
  await cliente.query(`
    UPDATE paciente SET ${colunas.map((coluna, i) => `${coluna} = $${i + 1}`).join(', ')}
     WHERE id_paciente = $${colunas.length + 1}
  `, [...Object.values(paciente), idPaciente]);
}
