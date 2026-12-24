# Backup automático do banco

Todo dia às 03:41 (horário de Brasília), o GitHub copia o banco do Supabase (todas as lojas e contas), cifra a cópia com a sua senha e guarda por 30 dias. O robô é o arquivo `.github/workflows/backup.yml`.

## Ligar (uma vez)

1. No Supabase, abra o projeto e toque em **Connect**. Em **Session pooler**, copie o endereço. Ele é parecido com
   `postgresql://postgres.xxxx:[YOUR-PASSWORD]@aws-0-sa-east-1.pooler.supabase.com:5432/postgres`.
   Troque `[YOUR-PASSWORD]` pela senha do banco. Se não lembra a senha, troque em Project Settings → Database → Reset database password; o sistema não usa essa senha, então trocar não atrapalha nada.
2. No GitHub, abra o repositório → **Settings** → **Secrets and variables** → **Actions** → **New repository secret** e crie:
   - `SUPABASE_DB_URL`: o endereço do passo 1.
   - `BACKUP_SENHA`: uma senha longa, só sua. **Anote fora do computador.** Sem ela, nenhuma cópia abre.
3. Para testar na hora: aba **Actions** → **Backup do banco** → **Run workflow**. Em um ou dois minutos aparece a cópia no fim da página da execução, em **Artifacts**.

Se faltar algum dos dois segredos, o robô só deixa um aviso e não faz nada.

## Baixar e abrir uma cópia

1. Aba **Actions** → **Backup do banco** → escolha o dia → em **Artifacts**, baixe `backup-AAAA-MM-DD` (vem um .zip com o arquivo `.dump.gpg`).
2. Decifre com o GnuPG (no Windows, instale o Gpg4win):
   ```
   gpg -d -o banco.dump backup-AAAA-MM-DD.dump.gpg
   ```
   Ele pede a `BACKUP_SENHA`.

## Restaurar (se o banco se perder)

Num projeto Supabase novo e vazio, rode primeiro no SQL Editor (o Supabase abre tudo para o público por padrão; isto faz as permissões voltarem exatamente como eram):

```
create schema if not exists bi;
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on functions from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated;
```

Depois, no computador, com o endereço do banco novo no lugar de `NOVO_BANCO`:

```
pg_restore --no-owner --no-privileges --data-only --schema=auth -d "NOVO_BANCO" banco.dump
pg_restore --no-owner --schema=public --schema=bi -d "NOVO_BANCO" banco.dump
```

O primeiro traz as contas (logins); o segundo, as lojas com tudo dentro e as visões do BI. Por fim, devolva o padrão do Supabase no SQL Editor:

```
alter default privileges for role postgres in schema public grant all on tables to anon, authenticated;
alter default privileges for role postgres in schema public grant all on functions to anon, authenticated;
alter default privileges for role postgres in schema public grant all on sequences to anon, authenticated;
```

 O aviso `schema "public" already exists`, se aparecer, pode ser ignorado. Depois, troque o endereço e a chave do banco em `src/config.ts`, publique o site e refaça a senha do usuário `bi_leitura`.

Antes de restaurar por cima de um banco que ainda funciona, faça uma cópia dele: a restauração não desfaz.
