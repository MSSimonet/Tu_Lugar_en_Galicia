-- Permite guardar un token de usuario del sistema de Meta, que no vence: `expires_at` vacío
-- significa "no vence". Ver lib/instagram/graph.ts y app/api/admin/instagram/conectar.
--
-- CUÁNDO: solo antes de conectar Instagram con un token de ese tipo. El resto funciona igual con
-- o sin esta migración. No borra ni modifica filas.
--
-- CÓMO EJECUTAR: igual que 0009, pegar en el SQL Editor de Supabase.

alter table instagram_tokens
  alter column expires_at drop not null;

comment on column instagram_tokens.user_access_token is
  'Token del que se deriva el Page Access Token: de usuario (~60 días, lo extiende refrescar-token) o de un usuario del sistema de Meta (puede no vencer).';
comment on column instagram_tokens.expires_at is
  'Expiración de user_access_token. NULL = no vence (usuario del sistema de Meta).';
