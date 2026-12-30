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

Este passo a passo é testado todo mês pelo robô **Testar a cópia de segurança** (aba Actions): ele restaura a última cópia num banco vazio, com os comandos daqui, e compara tudo.

**1. Banco novo.** Num projeto Supabase novo e vazio, rode no SQL Editor (o Supabase abre tudo para o público por padrão; isto faz as permissões voltarem exatamente como eram):

```
create schema if not exists bi;
create role bi_leitura nologin;
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on functions from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated;
```

**2. Trazer a cópia.** No computador, com o endereço do banco novo no lugar de `NOVO_BANCO`, nesta ordem:

```
pg_restore --no-owner --no-privileges --data-only --schema=auth --table=users -d "NOVO_BANCO" banco.dump
pg_restore --no-owner --no-privileges --data-only --schema=auth --table=identities -d "NOVO_BANCO" banco.dump
pg_restore --no-owner --schema=public --schema=bi -d "NOVO_BANCO" banco.dump
```

Os dois primeiros trazem as contas (logins e senhas); o terceiro, as lojas com tudo dentro e as visões do BI. Podem aparecer, sem problema, os avisos `schema "public" already exists`, `schema "bi" already exists` e `permission denied to change default privileges`. Todo mundo precisa entrar de novo.

**3. Fechar.** Devolva o padrão do Supabase e religue as fotos e os avisos do programa do Windows, no SQL Editor:

```
alter default privileges for role postgres in schema public grant all on tables to anon, authenticated;
alter default privileges for role postgres in schema public grant all on functions to anon, authenticated;
alter default privileges for role postgres in schema public grant all on sequences to anon, authenticated;
insert into storage.buckets (id, name, public) values ('fotos', 'fotos', true) on conflict (id) do nothing;
create policy fotos_dono_grava on storage.objects for insert to authenticated with check (bucket_id = 'fotos' and (storage.foldername(name))[1] = public._dono()::text);
create policy fotos_dono_apaga on storage.objects for delete to authenticated using (bucket_id = 'fotos' and (storage.foldername(name))[1] = public._dono()::text);
alter publication supabase_realtime add table public.notificacoes;
```

**4. Religar o sistema.**

- Troque o endereço e a chave do banco em `src/config.ts` e em `db/migrations/017_notificacoes_relogio.sql`, e publique o site.
- Crie de novo a Edge Function `notificar` (com "Verify JWT" desligado) e rode a 017 no SQL Editor: é ela que manda as notificações.
- Em Authentication, refaça o endereço do site, o envio de e-mails (SMTP da Brevo) e os modelos de e-mail.
- Dê uma senha nova ao BI: `alter role bi_leitura login password '...'`.
- Atualize o segredo `SUPABASE_DB_URL` no GitHub, para o backup copiar o banco novo.

**Não vem na cópia:** as fotos dos produtos e o logo da loja ficam na área de arquivos do Supabase, fora do banco. Sem elas o sistema funciona, mas é preciso colocar as fotos de novo.

Antes de restaurar por cima de um banco que ainda funciona, faça uma cópia dele: a restauração não desfaz.
