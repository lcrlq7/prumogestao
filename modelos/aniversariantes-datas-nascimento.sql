-- Preenche a "Data de nascimento" (usada em Aniversariantes do mês) de cada pessoa, pelo nome.
-- Rode isso no Supabase → SQL Editor. Confira o "antes" e o "depois" com os SELECTs no final.
--
-- Como funciona: a tabela public.profiles guarda cada pessoa como {id, doc jsonb}; aqui só
-- acrescentamos a chave "birthdate" dentro do doc, sem mexer em mais nada.
--
-- Atenção: o nome usado aqui é só o INÍCIO do nome completo (ex.: 'Amanda G' casa com
-- "Amanda Gomes", "Amanda Garcia" etc.). Se duas pessoas tiverem o mesmo início, a atualização
-- vale pras duas — confira o SELECT "antes de atualizar" logo abaixo e ajuste o texto se precisar
-- (ex.: troque 'Amanda G' por 'Amanda Gomes Silva', bem mais específico).

-- ANTES: veja quem cada padrão de nome encontra (e quantas pessoas cada um casa)
select doc->>'name' as nome, count(*)
from public.profiles
where doc->>'name' ilike any (array[
  'Adilson%', 'Amanda G%', 'Amanda C%', 'Ana Carolina%', 'Ana Clara Ayres%', 'Ana Julia%',
  'Anna Clara Brito%', 'Elida%', 'Jullia Alvarenga%', 'Lahis%', 'Luciene%', 'Lucas Gabryel%',
  'Marcela%', 'Maria Antonelly%', 'Maria Julia%', 'Maria Vitoria%', 'Miriã%', 'Narunna%',
  'Priscila%', 'Tayana%', 'Vitor%', 'Thiago Siqueira%', 'Jose Augusto%', 'Jose Adineo%'
])
group by 1 order by 1;

-- ATUALIZAÇÃO (cada linha é uma pessoa da sua lista)
update public.profiles set doc = jsonb_set(doc, '{birthdate}', '"1978-02-28"') where doc->>'name' ilike 'Adilson%';
update public.profiles set doc = jsonb_set(doc, '{birthdate}', '"2003-05-19"') where doc->>'name' ilike 'Amanda G%';
update public.profiles set doc = jsonb_set(doc, '{birthdate}', '"2006-03-26"') where doc->>'name' ilike 'Amanda C%';
update public.profiles set doc = jsonb_set(doc, '{birthdate}', '"1989-02-01"') where doc->>'name' ilike 'Ana Carolina%';
update public.profiles set doc = jsonb_set(doc, '{birthdate}', '"2007-01-28"') where doc->>'name' ilike 'Ana Clara Ayres%';
update public.profiles set doc = jsonb_set(doc, '{birthdate}', '"2006-02-09"') where doc->>'name' ilike 'Ana Julia%';
update public.profiles set doc = jsonb_set(doc, '{birthdate}', '"2007-07-26"') where doc->>'name' ilike 'Anna Clara Brito%';
update public.profiles set doc = jsonb_set(doc, '{birthdate}', '"1999-03-05"') where doc->>'name' ilike 'Elida%';
update public.profiles set doc = jsonb_set(doc, '{birthdate}', '"2005-06-05"') where doc->>'name' ilike 'Jullia Alvarenga%';
update public.profiles set doc = jsonb_set(doc, '{birthdate}', '"1996-02-19"') where doc->>'name' ilike 'Lahis%';
update public.profiles set doc = jsonb_set(doc, '{birthdate}', '"1970-04-05"') where doc->>'name' ilike 'Luciene%';
update public.profiles set doc = jsonb_set(doc, '{birthdate}', '"2006-08-23"') where doc->>'name' ilike 'Lucas Gabryel%';
update public.profiles set doc = jsonb_set(doc, '{birthdate}', '"2001-12-24"') where doc->>'name' ilike 'Marcela%';
update public.profiles set doc = jsonb_set(doc, '{birthdate}', '"2005-05-29"') where doc->>'name' ilike 'Maria Antonelly%';
update public.profiles set doc = jsonb_set(doc, '{birthdate}', '"1996-10-29"') where doc->>'name' ilike 'Maria Julia%';
update public.profiles set doc = jsonb_set(doc, '{birthdate}', '"2005-07-29"') where doc->>'name' ilike 'Maria Vitoria%';
update public.profiles set doc = jsonb_set(doc, '{birthdate}', '"1991-03-28"') where doc->>'name' ilike 'Miriã%';
update public.profiles set doc = jsonb_set(doc, '{birthdate}', '"1988-06-13"') where doc->>'name' ilike 'Narunna%';
update public.profiles set doc = jsonb_set(doc, '{birthdate}', '"1984-07-02"') where doc->>'name' ilike 'Priscila%';
update public.profiles set doc = jsonb_set(doc, '{birthdate}', '"1999-08-05"') where doc->>'name' ilike 'Tayana%';
update public.profiles set doc = jsonb_set(doc, '{birthdate}', '"1996-06-26"') where doc->>'name' ilike 'Vitor%';
update public.profiles set doc = jsonb_set(doc, '{birthdate}', '"1996-01-02"') where doc->>'name' ilike 'Thiago Siqueira%';
update public.profiles set doc = jsonb_set(doc, '{birthdate}', '"1970-03-22"') where doc->>'name' ilike 'Jose Augusto%';
update public.profiles set doc = jsonb_set(doc, '{birthdate}', '"1980-07-22"') where doc->>'name' ilike 'Jose Adineo%';

-- DEPOIS: confira se bateu certo (nome + data salva)
select doc->>'name' as nome, doc->>'birthdate' as nascimento
from public.profiles
where doc->>'birthdate' is not null
order by nome;
