-- Phase 6 — MR BLUE pilotable depuis l'admin.
-- 1) Origine « mrblue » pour les membres créés depuis un profil de chat.
-- 2) Lien chat_users ↔ members (profil de chat converti en fiche membre).
-- Les réglages MR BLUE (connaissances + chat) vivent dans la table
-- site_settings (clé « mrblue », jsonb) — pas de DDL nécessaire.

-- 1) Étendre la liste des origines acceptées.
alter table members drop constraint if exists members_origin_check;
alter table members add constraint members_origin_check
  check (origin in ('manual','import','recruitment','payment','mrblue'));

-- 2) Liaison dans les deux sens (nullable, suppression sans cascade).
alter table members
  add column if not exists chat_user_id text references chat_users(id) on delete set null;

alter table chat_users
  add column if not exists member_id uuid references members(id) on delete set null;

create index if not exists members_chat_user_id_idx on members(chat_user_id);
create index if not exists chat_users_member_id_idx on chat_users(member_id);
