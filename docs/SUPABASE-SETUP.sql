-- ============================================================================
-- BLUE — SUPABASE-SETUP.sql
-- Concatenation des migrations dans l ordre. Executer en une seule fois.
-- ============================================================================


-- >>>>>>>>>>>>>>>>>>>>>>>> 0001_init.sql <<<<<<<<<<<<<<<<<<<<<<<<

-- BLUE Academy — schema initial
-- A exécuter une fois dans l'éditeur SQL Supabase (ou via `supabase db push`).

create extension if not exists "pgcrypto";

-- ─── Comptes admin ──────────────────────────────────────────────────────────
create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  password_hash text not null,
  created_at timestamptz not null default now()
);

-- ─── Formations ─────────────────────────────────────────────────────────────
create table if not exists courses (
  id text primary key,
  title text not null,
  description text not null default '',
  category text not null default 'environnement',
  level text not null default 'Débutant',
  duration text not null default '',
  video text not null default '',
  sections jsonb not null default '[]',
  resources jsonb not null default '[]',
  quiz jsonb not null default '[]',
  enrolled integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ─── Inscriptions ───────────────────────────────────────────────────────────
create table if not exists registrations (
  id bigint generated always as identity primary key,
  course_id text not null references courses(id) on delete cascade,
  first_name text not null,
  last_name text not null,
  age integer,
  organization text,
  whatsapp text not null,
  email text not null,
  created_at timestamptz not null default now(),
  unique (course_id, email)
);

-- ─── Résultats de quiz ──────────────────────────────────────────────────────
create table if not exists quiz_results (
  id bigint generated always as identity primary key,
  course_id text not null references courses(id) on delete cascade,
  email text not null,
  score integer not null,
  correct integer not null,
  total integer not null,
  passed boolean not null,
  created_at timestamptz not null default now()
);

-- ─── Demandes de certificat officiel ────────────────────────────────────────
create table if not exists certificate_requests (
  id bigint generated always as identity primary key,
  course_id text not null references courses(id) on delete cascade,
  course_title text not null,
  email text not null,
  first_name text not null,
  last_name text not null,
  score integer not null,
  payment_info text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now()
);

-- ─── Utilisateurs du chatbot MR BLUE ────────────────────────────────────────
create table if not exists chat_users (
  id text primary key,
  session_id text not null unique,
  last_name text,
  first_name text,
  age text,
  location text,
  job text,
  is_member boolean not null default false,
  motivation text,
  created_at timestamptz not null default now()
);

create table if not exists chat_messages (
  id bigint generated always as identity primary key,
  chat_user_id text not null references chat_users(id) on delete cascade,
  user_message text not null,
  ai_response text not null,
  created_at timestamptz not null default now()
);

-- ─── Bénévole du mois ───────────────────────────────────────────────────────
create table if not exists volunteer_of_month (
  id bigint generated always as identity primary key,
  first_name text not null,
  last_name text not null,
  location text,
  photo_url text,
  actions text,
  contribution text,
  period timestamptz not null default now(),
  active boolean not null default true
);

-- ─── RLS : refusé par défaut, seule la clé service_role (utilisée uniquement
--     côté serveur dans lib/db/*.server.js) contourne ces règles.
alter table users enable row level security;
alter table courses enable row level security;
alter table registrations enable row level security;
alter table quiz_results enable row level security;
alter table certificate_requests enable row level security;
alter table chat_users enable row level security;
alter table chat_messages enable row level security;
alter table volunteer_of_month enable row level security;

-- ─── Données initiales : les 3 formations par défaut (reprises de l'ancien
--     lib/store.js localStorage) pour que l'Academy ne soit pas vide.
insert into courses (id, title, description, category, level, duration, video, sections, resources, quiz, enrolled)
values (
  'intro-pollution-plastique',
  'Introduction à la Pollution Plastique',
  'Comprendre les enjeux de la pollution plastique en Côte d''Ivoire et dans le monde.',
  'environnement', 'Débutant', '2h', 'https://www.youtube.com/embed/Ug_Uix88_xE',
  '[
    {"title":"1. La crise du plastique mondiale","content":"Chaque année, plus de 300 millions de tonnes de plastique sont produites dans le monde. Une grande partie de ce plastique finit dans nos océans, nos rivières et nos sols, menaçant les écosystèmes et la santé humaine.\n\nEn Côte d''Ivoire, la pollution plastique représente un défi majeur pour l''environnement urbain et côtier d''Abidjan jusqu''aux zones rurales."},
    {"title":"2. Impact sur les écosystèmes","content":"Le plastique met des centaines d''années à se décomposer. En se fragmentant, il forme des microplastiques qui s''infiltrent dans la chaîne alimentaire.\n\nLes animaux marins ingèrent ces particules, et elles se retrouvent finalement dans nos assiettes. La dégradation des récifs coralliens et des mangroves côtières est directement liée à la pollution plastique."},
    {"title":"3. Solutions et alternatives","content":"La lutte contre la pollution plastique passe par plusieurs axes : la réduction à la source, le recyclage et la valorisation des déchets, l''éducation et la sensibilisation des communautés.\n\nBLUE agit sur tous ces fronts en Côte d''Ivoire depuis 2022, formant des ambassadeurs et mobilisant les communautés pour un avenir durable."},
    {"title":"4. Le rôle de chaque citoyen","content":"Chaque geste compte dans la lutte contre la pollution plastique. Réduire l''usage du plastique à usage unique, trier ses déchets, participer aux collectes de nettoyage, et sensibiliser son entourage sont des actions concrètes à notre portée.\n\nBLUE vous accompagne pour devenir un ambassadeur de l''environnement dans votre communauté."}
  ]'::jsonb,
  '[{"name":"Guide de réduction plastique BLUE","url":"/docs/blue-guide.pdf"}]'::jsonb,
  '[
    {"question":"Combien de tonnes de plastique sont produites chaque année dans le monde ?","options":["100 millions","200 millions","300 millions","500 millions"],"answer":2},
    {"question":"Quelle est l''une des principales conséquences des microplastiques ?","options":["Augmentation de la température","Infiltration dans la chaîne alimentaire","Réduction de la pluie","Amélioration du sol"],"answer":1},
    {"question":"En quelle année BLUE a-t-elle été fondée ?","options":["2018","2020","2022","2024"],"answer":2},
    {"question":"Quelle ville abrite le siège de BLUE ?","options":["Bouaké","Yamoussoukro","Abidjan","San-Pédro"],"answer":2},
    {"question":"Quel est l''un des axes d''action de BLUE pour lutter contre le plastique ?","options":["Produire plus de plastique","Sensibilisation des communautés","Importer du plastique","Exporter des déchets"],"answer":1}
  ]'::jsonb,
  0
), (
  'formation-ambassadeur',
  'Formation Ambassadeur Environnemental',
  'Devenez un ambassadeur BLUE et mobilisez votre communauté pour la protection de l''environnement.',
  'formation', 'Intermédiaire', '3h', 'https://www.youtube.com/embed/Ug_Uix88_xE',
  '[
    {"title":"1. Le rôle de l''Ambassadeur BLUE","content":"Un ambassadeur BLUE est un leader communautaire formé pour sensibiliser, mobiliser et agir en faveur de l''environnement. Il représente BLUE dans sa communauté et organise des actions de sensibilisation.\n\nLa formation d''ambassadeur est le cœur du programme de BLUE depuis sa fondation en 2022."},
    {"title":"2. Techniques de sensibilisation communautaire","content":"La sensibilisation efficace repose sur des méthodes éprouvées : la communication de proximité, les animations en groupe, l''utilisation des réseaux sociaux, et les partenariats avec les acteurs locaux.\n\nVous apprendrez à adapter votre message selon votre public cible : enfants, adultes ou décideurs."},
    {"title":"3. Organisation d''événements environnementaux","content":"Organiser une collecte de nettoyage, un atelier de recyclage ou une campagne de sensibilisation demande méthode et rigueur.\n\nCette section vous guide étape par étape dans la planification, la mobilisation, la réalisation et le bilan de vos actions environnementales."},
    {"title":"4. Reportage et documentation","content":"Documenter vos actions est essentiel pour mesurer l''impact, rendre compte à BLUE, et partager vos succès avec la communauté.\n\nVous découvrirez comment photographier, filmer et rédiger des rapports d''activité de qualité."},
    {"title":"5. Rejoindre le réseau BLUE","content":"En tant qu''ambassadeur certifié BLUE, vous intégrez un réseau de militants environnementaux engagés à travers toute la Côte d''Ivoire.\n\nVous bénéficierez de formations continues, d''un accès à des ressources exclusives, et d''un accompagnement personnalisé de l''équipe BLUE."}
  ]'::jsonb,
  '[{"name":"Manuel de l''Ambassadeur BLUE","url":"/docs/blue-guide.pdf"},{"name":"Kit de sensibilisation communautaire","url":"/docs/blue-guide.pdf"}]'::jsonb,
  '[
    {"question":"Quel est le rôle principal d''un Ambassadeur BLUE ?","options":["Collecter des fonds","Sensibiliser et mobiliser sa communauté","Gérer les finances de BLUE","Construire des bâtiments"],"answer":1},
    {"question":"Quelle compétence est essentielle pour un ambassadeur efficace ?","options":["La programmation informatique","La communication de proximité","La comptabilité","La médecine"],"answer":1},
    {"question":"Pourquoi est-il important de documenter ses actions ?","options":["Pour avoir plus de vacances","Pour mesurer l''impact et rendre compte","Pour recevoir plus d''argent","Pour quitter BLUE"],"answer":1},
    {"question":"Quel type d''événement un ambassadeur peut-il organiser ?","options":["Concert de musique","Collecte de nettoyage","Match de football","Concours de cuisine"],"answer":1},
    {"question":"Qu''est-ce que le réseau BLUE offre aux ambassadeurs certifiés ?","options":["Un salaire mensuel","Des formations continues et de l''accompagnement","Un logement gratuit","Un véhicule de service"],"answer":1}
  ]'::jsonb,
  0
), (
  'recyclage-economie-circulaire',
  'Recyclage et Économie Circulaire',
  'Maîtrisez les principes du recyclage et de l''économie circulaire pour agir concrètement.',
  'environnement', 'Avancé', '4h', 'https://www.youtube.com/embed/Ug_Uix88_xE',
  '[
    {"title":"1. Principes de l''économie circulaire","content":"L''économie circulaire vise à maintenir les ressources en circulation le plus longtemps possible, à extraire la valeur maximale pendant leur utilisation, puis à récupérer et régénérer les produits et matériaux en fin de vie.\n\nElle s''oppose à l''économie linéaire « produire, utiliser, jeter » qui épuise les ressources naturelles."},
    {"title":"2. Le tri des déchets en pratique","content":"Un tri efficace est la première étape du recyclage. Vous apprendrez à identifier les différents types de plastiques (PET, HDPE, PVC, LDPE, PP, PS), à comprendre les symboles de recyclage.\n\nVous saurez mettre en place un système de tri adapté à votre environnement, qu''il soit domestique ou professionnel."},
    {"title":"3. Valorisation des déchets plastiques","content":"Les déchets plastiques peuvent être transformés en nouvelles ressources : granulés pour la fabrication de nouveaux produits, matériaux de construction, mobilier urbain.\n\nDécouvrez les technologies de valorisation disponibles en Afrique et les initiatives locales innovantes qui transforment les déchets en opportunités économiques."},
    {"title":"4. Modèles économiques durables","content":"L''économie circulaire ouvre de nouvelles opportunités entrepreneuriales. Des modèles comme l''éco-conception, la location plutôt que la vente, la réparation et la remise à neuf créent de la valeur tout en réduisant les déchets.\n\nDécouvrez des cas concrets d''entreprises africaines qui ont réussi cette transition vers la durabilité."}
  ]'::jsonb,
  '[{"name":"Guide du recyclage en Côte d''Ivoire","url":"/docs/blue-guide.pdf"}]'::jsonb,
  '[
    {"question":"Quel est le principe fondamental de l''économie circulaire ?","options":["Produire plus","Maintenir les ressources en circulation","Importer plus","Exporter plus"],"answer":1},
    {"question":"Quel est le symbole qui identifie un plastique recyclable ?","options":["Un carré","Un triangle avec un numéro","Un cercle","Une étoile"],"answer":1},
    {"question":"Comment les déchets plastiques peuvent-ils être valorisés ?","options":["En les brûlant","En les enfouissant","En les transformant en granulés ou matériaux","En les jetant à la mer"],"answer":2},
    {"question":"Qu''est-ce que l''éco-conception ?","options":["Concevoir des produits sans tenir compte de l''environnement","Concevoir des produits en intégrant les critères environnementaux dès la création","Importer des produits écologiques","Exporter des déchets"],"answer":1},
    {"question":"Quelle est l''alternative à l''économie linéaire ?","options":["L''économie circulaire","L''économie informelle","L''économie de marché","L''économie planifiée"],"answer":0}
  ]'::jsonb,
  0
)
on conflict (id) do nothing;

insert into volunteer_of_month (first_name, last_name, location, photo_url, actions, contribution, period, active)
select 'Amenan', 'Kouassi', 'Abidjan, Côte d''Ivoire', null,
  'Organisation de 12 collectes de nettoyage, sensibilisation de 500 personnes dans les quartiers d''Abobo et d''Adjamé.',
  'Collecte de 2 tonnes de plastique, formation de 30 jeunes ambassadeurs environnementaux.',
  now(), true
where not exists (select 1 from volunteer_of_month);


-- >>>>>>>>>>>>>>>>>>>>>>>> 0002_admin_journal.sql <<<<<<<<<<<<<<<<<<<<<<<<

-- BLUE — Journal des connexions et des activités de l'administration (phase 1)
-- Préparée pour la phase 7 (pilote Supabase). Correspond à data/admin-logins.json
-- et data/admin-activities.json du pilote local.
-- Le journal est en lecture seule depuis l'admin : aucune route ne supprime de ligne.

create extension if not exists "pgcrypto";

create table if not exists admin_login_logs (
  id uuid primary key default gen_random_uuid(),
  at timestamptz not null default now(),
  name text not null,
  department text not null,
  email text,
  success boolean not null,
  reason text,                          -- motif d'échec (« Mot de passe incorrect »…)
  ip text,
  user_agent text,
  browser text,
  os text,
  device text,                          -- Ordinateur / Mobile / Tablette
  expires_at timestamptz,               -- fin prévue de la session (8 h)
  logout_at timestamptz,
  logout_reason text
);

create index if not exists admin_login_logs_at_idx on admin_login_logs (at desc);
create index if not exists admin_login_logs_name_idx on admin_login_logs (name);

create table if not exists admin_activity_logs (
  id uuid primary key default gen_random_uuid(),
  at timestamptz not null default now(),
  login_id uuid references admin_login_logs(id) on delete set null,
  name text not null,
  department text not null,
  email text,
  action text not null,                 -- Création, Modification, Suppression, Publication…
  module text not null,                 -- Contenu, Webmaster, Formations, Médias…
  target text,                          -- élément concerné (titre lisible)
  changes jsonb not null default '[]'   -- [{ "field", "from", "to" }]
);

create index if not exists admin_activity_logs_at_idx on admin_activity_logs (at desc);
create index if not exists admin_activity_logs_module_idx on admin_activity_logs (module);

alter table admin_login_logs enable row level security;
alter table admin_activity_logs enable row level security;


-- >>>>>>>>>>>>>>>>>>>>>>>> 0003_content_settings.sql <<<<<<<<<<<<<<<<<<<<<<<<

-- BLUE — Contenus éditables et réglages du site (phase 1)
-- Préparée pour la phase 7. Correspond à data/content.json et data/settings.json.
-- Une ligne par clé ; value = null quand la valeur par défaut (définie dans le
-- code) est rétablie.

create table if not exists site_content (
  key text primary key,
  value jsonb,
  is_default boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by_name text,
  updated_by_department text
);

create table if not exists site_settings (
  key text primary key,                 -- ex. « departments »
  value jsonb,
  is_default boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by_name text,
  updated_by_department text
);

alter table site_content enable row level security;
alter table site_settings enable row level security;


-- >>>>>>>>>>>>>>>>>>>>>>>> 0004_media.sql <<<<<<<<<<<<<<<<<<<<<<<<

-- BLUE — Médiathèque (phase 1)
-- Préparée pour la phase 7. Correspond à data/media.json du pilote local.
-- Les fichiers seront stockés dans le bucket Supabase Storage « media »
-- (envoi direct depuis le navigateur par URL signée, pour contourner la
-- limite de 4,5 Mo par requête de Vercel).

create table if not exists media (
  id uuid primary key default gen_random_uuid(),
  type text not null check (type in ('image', 'video', 'pdf')),
  folder text not null default 'general',
  url text not null unique,
  storage_path text not null,
  original_name text not null,
  mime text not null,
  size bigint not null,
  width integer,
  height integer,
  alt text not null default '',
  created_at timestamptz not null default now(),
  uploaded_by_name text,
  uploaded_by_department text
);

create index if not exists media_type_folder_idx on media (type, folder);
alter table media enable row level security;

-- Le bucket Storage des médias est "uploads" (créé en 0012, public) ; l'ancien
-- bucket "media" est supprimé en 0013. Écritures par le serveur uniquement.


-- >>>>>>>>>>>>>>>>>>>>>>>> 0005_audit_columns.sql <<<<<<<<<<<<<<<<<<<<<<<<

-- BLUE — Auteur des dernières modifications (« Modifié le … par … ») (phase 1)
-- Préparée pour la phase 7. Ajoute les colonnes que le pilote local renseigne
-- déjà dans data/courses.json, data/volunteers.json et data/certificate-requests.json.

alter table courses
  add column if not exists created_by_name text,
  add column if not exists created_by_department text,
  add column if not exists updated_by_name text,
  add column if not exists updated_by_department text;

alter table volunteer_of_month
  add column if not exists updated_at timestamptz,
  add column if not exists updated_by_name text,
  add column if not exists updated_by_department text;

alter table certificate_requests
  add column if not exists updated_at timestamptz,
  add column if not exists updated_by_name text,
  add column if not exists updated_by_department text;


-- >>>>>>>>>>>>>>>>>>>>>>>> 0006_projects.sql <<<<<<<<<<<<<<<<<<<<<<<<

-- BLUE — Projets (phase 1 : structure ; édition depuis l'admin dans une phase ultérieure)
-- Préparée pour la phase 7. Correspond à data/projects.json du pilote local,
-- amorcé depuis json/data.json (mêmes champs, en snake_case).

create table if not exists projects (
  id text primary key,                  -- = slug
  slug text not null unique,
  title text not null,
  description jsonb not null default '[]',   -- paragraphes (champ « desc » du JSON)
  year text,
  thumbnail text,
  images jsonb not null default '[]',
  tags jsonb not null default '[]',          -- champ « tech » du JSON
  categories integer[] not null default '{}',-- champ « category » du JSON
  show boolean not null default true,
  preview text,
  code text,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by_name text,
  created_by_department text,
  updated_by_name text,
  updated_by_department text
);

alter table projects enable row level security;


-- >>>>>>>>>>>>>>>>>>>>>>>> 0007_volunteer_of_month_v2.sql <<<<<<<<<<<<<<<<<<<<<<<<

-- BLUE — Bénévole du mois v2 (phase 3)
-- Préparée pour la phase 7. Historique des fiches (une par mois), publication
-- unique, notification planifiée par canaux (popup/bannière/pétales),
-- fréquence d'affichage, version de republication et textes personnalisés.
-- updated_at / updated_by_* existent déjà (0005_audit_columns).

alter table volunteer_of_month
  add column if not exists month text,                    -- « 2024-01 »
  add column if not exists published boolean not null default false,
  add column if not exists notify_enabled boolean not null default false,
  add column if not exists show_popup boolean not null default true,
  add column if not exists show_banner boolean not null default false,
  add column if not exists show_petals boolean not null default true,
  add column if not exists notify_from timestamptz,
  add column if not exists notify_until timestamptz,
  add column if not exists popup_delay_ms integer not null default 1800,
  add column if not exists frequency text not null default 'session'
    check (frequency in ('session', 'day', 'always')),
  add column if not exists notify_version integer not null default 1,
  add column if not exists text_badge text,
  add column if not exists text_banner text,
  add column if not exists text_popup_button text,
  add column if not exists text_banner_button text;

-- Migration des données : l'ancien champ `active` devient `published` et la
-- notification reste activée pour le bénévole d'amorçage (comportement inchangé).
update volunteer_of_month
set published = active,
    notify_enabled = active,
    show_banner = active,
    month = coalesce(month, to_char(period, 'YYYY-MM'))
where published is distinct from active
   or notify_enabled is distinct from active
   or month is null;

-- Si plusieurs fiches étaient actives, seule la plus récente reste publiée.
update volunteer_of_month v
set published = false, notify_enabled = false
where v.published
  and v.id <> (select id from volunteer_of_month where published order by id desc limit 1);

-- Un seul bénévole par mois.
create unique index if not exists volunteer_of_month_month_key
  on volunteer_of_month (month)
  where month is not null;

-- Un seul publié à la fois.
create unique index if not exists volunteer_of_month_one_published
  on volunteer_of_month (published)
  where published;


-- >>>>>>>>>>>>>>>>>>>>>>>> 0008_recruitment.sql <<<<<<<<<<<<<<<<<<<<<<<<

-- Migration 0008 : Recrutement (formulaires, candidatures, clics sur boutons-liens)
-- Phase 4 du chantier BLUE — pilote supabase préparé pour la phase 7.

create extension if not exists citext;

create table if not exists recruitment_forms (
  id                  uuid primary key default gen_random_uuid(),
  slug                text not null unique,
  title               text not null,
  type                text not null,
  type_other          text,
  summary             text,
  description         text,
  cover_image         text,
  location            text,
  confirmation_message text,
  max_submissions     integer,
  position            integer not null default 0,
  featured            boolean not null default false,
  published           boolean not null default false,
  hidden              boolean not null default false,
  visible_from        timestamptz,
  visible_until       timestamptz,
  apply_from          timestamptz,
  apply_until         timestamptz,
  fields              jsonb not null default '[]'::jsonb,
  buttons             jsonb not null default '[]'::jsonb,
  created_by          text,
  updated_by          text,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

create table if not exists recruitment_submissions (
  id          uuid primary key default gen_random_uuid(),
  form_id     uuid not null references recruitment_forms(id) on delete cascade,
  answers     jsonb not null default '{}'::jsonb,
  email       citext,
  phone       text,
  ip          inet,
  status      text not null default 'new'
              check (status in ('new','reviewed','shortlisted','accepted','rejected')),
  note        text,
  created_at  timestamptz not null default now(),
  -- Anti-doublon : une seule candidature par email OU par téléphone et par recrutement.
  unique (form_id, email),
  unique (form_id, phone)
);

create table if not exists recruitment_status_history (
  id            uuid primary key default gen_random_uuid(),
  submission_id uuid not null references recruitment_submissions(id) on delete cascade,
  from_status   text,
  to_status     text not null,
  changed_by    text,
  changed_at    timestamptz not null default now()
);

create table if not exists recruitment_link_clicks (
  id         uuid primary key default gen_random_uuid(),
  form_id    uuid not null references recruitment_forms(id) on delete cascade,
  button_id  text not null,
  clicked_at timestamptz not null default now()
);

-- Index
create index if not exists idx_recruitment_forms_slug        on recruitment_forms (slug);
create index if not exists idx_recruitment_subs_form_id      on recruitment_submissions (form_id);
create index if not exists idx_recruitment_subs_status       on recruitment_submissions (status);
create index if not exists idx_recruitment_subs_created_at   on recruitment_submissions (created_at);
create index if not exists idx_recruitment_history_subs      on recruitment_status_history (submission_id);
create index if not exists idx_recruitment_clicks_form_id    on recruitment_link_clicks (form_id);

-- updated_at automatique sur les formulaires
create or replace function set_recruitment_forms_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists trg_recruitment_forms_updated_at on recruitment_forms;
create trigger trg_recruitment_forms_updated_at
  before update on recruitment_forms
  for each row execute function set_recruitment_forms_updated_at();

-- RLS : aucune policy publique — tout passe par le serveur (service role).
alter table recruitment_forms            enable row level security;
alter table recruitment_submissions      enable row level security;
alter table recruitment_status_history   enable row level security;
alter table recruitment_link_clicks      enable row level security;


-- >>>>>>>>>>>>>>>>>>>>>>>> 0009_members_learners_payments.sql <<<<<<<<<<<<<<<<<<<<<<<<

-- Migration 0009 : Membres BLUE, sessions apprenants, accès aux formations
-- et paiements manuels. Phase 5A — pilote supabase préparé pour la phase 7.

-- ─── Membres ────────────────────────────────────────────────────────────────
-- kind 'member' = membre BLUE (BLUE-ADH-NNNN), 'external' = apprenant payant
-- (BLUE-EXT-NNNN). L'identifiant n'est jamais réattribué (member_sequence).
create table if not exists members (
  id               uuid primary key default gen_random_uuid(),
  kind             text not null default 'member' check (kind in ('member','external')),
  identifier       text not null unique,
  first_name       text not null,
  last_name        text not null,
  phone            text not null,
  email            citext,
  commune          text,
  joined_at        timestamptz not null default now(),
  status           text not null default 'pending'
                   check (status in ('active','pending','inactive')),
  activities_count integer not null default 0,
  tshirt           boolean not null default false,
  department       text,
  notes            text,
  origin           text not null default 'manual'
                   check (origin in ('manual','import','recruitment','payment')),
  submission_id    uuid references recruitment_submissions(id) on delete set null,
  -- Code d'accès : haché bcrypt, révoqué en incrémentant code_version ou en
  -- passant access_disabled à true. Le code en clair n'est jamais stocké.
  access_code_hash text,
  code_version     integer not null default 0,
  access_disabled  boolean not null default false,
  created_by       text,
  updated_by       text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

-- Le téléphone est unique ; l'email est unique quand il est renseigné.
create unique index if not exists idx_members_phone  on members (phone);
create unique index if not exists idx_members_email  on members (email) where email is not null;
create index if not exists idx_members_status        on members (status);
create index if not exists idx_members_kind          on members (kind);

-- Séquence d'identifiants : jamais réattribuée, même après suppression.
create table if not exists member_sequence (
  kind text primary key check (kind in ('member','external')),
  next integer not null default 1
);
insert into member_sequence (kind) values ('member'), ('external')
on conflict (kind) do nothing;

-- ─── Sessions apprenants ────────────────────────────────────────────────────
-- Le cookie jose porte { sub: member_id, cv: code_version } ; une session est
-- révoquée si code_version a changé ou access_disabled est vrai. Cette table
-- matérialise les sessions actives (optionnel : audit, révocation ciblée).
create table if not exists learner_sessions (
  id          uuid primary key default gen_random_uuid(),
  member_id   uuid not null references members(id) on delete cascade,
  code_version integer not null,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null,
  revoked_at  timestamptz
);
create index if not exists idx_learner_sessions_member on learner_sessions (member_id);

-- ─── Accès aux formations ───────────────────────────────────────────────────
-- Un accès payant validé (ou manuel) à une formation pour un apprenant.
-- Les membres actifs n'ont pas besoin de ligne : l'accès est calculé.
create table if not exists course_access (
  id         uuid primary key default gen_random_uuid(),
  member_id  uuid not null references members(id) on delete cascade,
  course_id  text not null references courses(id) on delete cascade,
  payment_id uuid,
  granted_at timestamptz not null default now(),
  unique (member_id, course_id)
);
create index if not exists idx_course_access_member on course_access (member_id);
create index if not exists idx_course_access_course on course_access (course_id);

-- ─── Paiements manuels (Mobile Money) ───────────────────────────────────────
create table if not exists payments (
  id              uuid primary key default gen_random_uuid(),
  course_id       text not null references courses(id) on delete cascade,
  course_title    text,
  amount_fcfa     integer,
  first_name      text not null,
  last_name       text not null,
  phone           text not null,
  email           citext,
  operator        text not null check (operator in ('orange','mtn','moov','wave')),
  -- Référence de transaction unique : anti-doublon de déclaration.
  transaction_ref text not null unique,
  screenshot      text,
  status          text not null default 'pending'
                  check (status in ('pending','validated','rejected')),
  reject_reason   text,
  member_id       uuid references members(id) on delete set null,
  ip              inet,
  decided_by      text,
  decided_at      timestamptz,
  created_at      timestamptz not null default now()
);
create index if not exists idx_payments_status     on payments (status);
create index if not exists idx_payments_created_at on payments (created_at);
create index if not exists idx_payments_phone      on payments (phone);

-- ─── Colonnes ajoutées sur les tables existantes ────────────────────────────
alter table courses
  add column if not exists price_fcfa integer not null default 0;

alter table quiz_results
  add column if not exists learner_id uuid references members(id) on delete set null;

alter table certificate_requests
  add column if not exists learner_id uuid references members(id) on delete set null;

create index if not exists idx_quiz_results_learner        on quiz_results (learner_id);
create index if not exists idx_certificate_req_learner     on certificate_requests (learner_id);

-- updated_at automatique sur les membres
create or replace function set_members_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists trg_members_updated_at on members;
create trigger trg_members_updated_at
  before update on members
  for each row execute function set_members_updated_at();

-- RLS : aucune policy publique — tout passe par le serveur (service role).
alter table members            enable row level security;
alter table member_sequence    enable row level security;
alter table learner_sessions   enable row level security;
alter table course_access      enable row level security;
alter table payments           enable row level security;


-- >>>>>>>>>>>>>>>>>>>>>>>> 0010_courses_v2.sql <<<<<<<<<<<<<<<<<<<<<<<<

-- Migration 0010 : Formations v2 — statut brouillon/publié, source PDF,
-- métadonnées IA, seuil de réussite, durée du quiz, progression des
-- apprenants. Phase 5B — pilote supabase préparé pour la phase 7.

-- ─── Formations ─────────────────────────────────────────────────────────────
alter table courses
  -- Cycle de vie : 'draft' (brouillon, invisible publiquement) | 'published'.
  -- Les formations existantes restent publiées (défaut 'published').
  add column if not exists status        text not null default 'published'
                                       check (status in ('draft','published')),
  -- PDF source {name, url, storagePath} quand la formation vient d'un PDF.
  add column if not exists source_pdf    jsonb,
  -- Image de couverture (URL publique du média).
  add column if not exists cover         text,
  -- Seuil de réussite du quiz (en %), durée du quiz (en minutes).
  add column if not exists pass_threshold integer not null default 80
                                       check (pass_threshold between 1 and 100),
  add column if not exists quiz_duration_min integer not null default 20
                                       check (quiz_duration_min between 1 and 180),
  -- Objectifs pédagogiques, glossaire {term, definition}[].
  add column if not exists objectives    jsonb not null default '[]',
  add column if not exists glossary      jsonb not null default '[]',
  -- Métadonnées de génération IA (null pour les formations manuelles).
  add column if not exists ai_provider   text,
  add column if not exists ai_model      text,
  add column if not exists generated_at  timestamptz;

create index if not exists idx_courses_status on courses (status);

-- ─── Progression des apprenants ──────────────────────────────────────────────
-- Modules lus, enregistrés côté serveur (remplace le stockage navigateur).
create table if not exists learner_progress (
  id           uuid primary key default gen_random_uuid(),
  learner_id   uuid not null references members(id) on delete cascade,
  course_id    text not null references courses(id) on delete cascade,
  modules_read  integer[] not null default '{}',
  updated_at   timestamptz not null default now(),
  created_at   timestamptz not null default now(),
  unique (learner_id, course_id)
);

create index if not exists idx_progress_learner on learner_progress (learner_id);
create index if not exists idx_progress_course  on learner_progress (course_id);

alter table learner_progress enable row level security;


-- >>>>>>>>>>>>>>>>>>>>>>>> 0011_mrblue_chat_member.sql <<<<<<<<<<<<<<<<<<<<<<<<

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


-- >>>>>>>>>>>>>>>>>>>>>>>> 0012_phase7.sql <<<<<<<<<<<<<<<<<<<<<<<<

-- ─── Phase 7 : compte admin en base, limites de débit, suivi d'espace ────
--
-- Appliquer APRÈS 0001 → 0011. Idempotent (if not exists / or replace).

-- ─── 1. Identifiants du compte administrateur unique ─────────────────────
-- Une seule ligne (id = 1) : email + hash bcrypt. Jamais lisible par le
-- public : pas de policy, accès clé service uniquement. Si la ligne est
-- vide, les variables ADMIN_EMAIL / ADMIN_PASSWORD_HASH reprennent la main.
create table if not exists admin_credentials (
  id            smallint primary key default 1 check (id = 1),
  email         text not null,
  password_hash text not null,
  updated_at    timestamptz not null default now()
);
alter table admin_credentials enable row level security;

-- ─── 2. Limites de débit en base (remplace les compteurs en mémoire) ─────
create table if not exists rate_limits (
  key        text primary key,
  window_start timestamptz not null default now(),
  count      integer not null default 0
);
alter table rate_limits enable row level security;

-- Compteur par fenêtre fixe, atomique. p_inc = 1 pour enregistrer un essai,
-- 0 pour lire sans compter. Renvoie { over, retryAfter } (secondes avant la
-- fin de la fenêtre si over=true).
create or replace function check_rate_limit(p_key text, p_max integer, p_window integer, p_inc integer default 1)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
  v_start timestamptz;
begin
  insert into rate_limits (key, window_start, count)
  values (p_key, now(), least(p_inc, 1))
  on conflict (key) do update
    set window_start = case
          when rate_limits.window_start + make_interval(secs => p_window) < now()
          then now()
          else rate_limits.window_start
        end,
        count = case
          when rate_limits.window_start + make_interval(secs => p_window) < now()
          then least(p_inc, 1)
          else rate_limits.count + p_inc
        end
  returning count, window_start into v_count, v_start;

  -- Purge opportuniste des entrées expirées (1 chance sur 50).
  if random() < 0.02 then
    delete from rate_limits where window_start < now() - interval '1 day';
  end if;

  return jsonb_build_object(
    'over', v_count > p_max,
    'retryAfter', greatest(0, extract(epoch from (v_start + make_interval(secs => p_window) - now()))::integer)
  );
end;
$$;
revoke execute on function check_rate_limit(text, integer, integer, integer) from anon, authenticated;

-- ─── 3. Numérotation des membres (jamais réattribuée) ────────────────────
create or replace function next_member_id(p_kind text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_next integer;
begin
  insert into member_sequence (kind, next) values (p_kind, 2)
  on conflict (kind) do update set next = member_sequence.next + 1
  returning next - 1 into v_next;
  return v_next;
end;
$$;
revoke execute on function next_member_id(text) from anon, authenticated;

-- ─── 4. Relevés quotidiens d'espace (historique du dashboard stockage) ───
create table if not exists usage_snapshots (
  day        date primary key,
  db_bytes   bigint not null default 0,
  file_bytes bigint not null default 0,
  taken_at   timestamptz not null default now()
);
alter table usage_snapshots enable row level security;

-- Enregistre le relevé du jour (remplacé si déjà pris : on garde le plus récent).
create or replace function record_usage_snapshot(p_db_bytes bigint, p_file_bytes bigint)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into usage_snapshots (day, db_bytes, file_bytes)
  values (current_date, p_db_bytes, p_file_bytes)
  on conflict (day) do update
    set db_bytes = excluded.db_bytes,
        file_bytes = excluded.file_bytes,
        taken_at = now();
end;
$$;
revoke execute on function record_usage_snapshot(bigint, bigint) from anon, authenticated;

-- ─── 5. Relevé global d'espace (base + storage) ──────────────────────────
create or replace function get_platform_usage()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_db bigint;
  v_tables jsonb;
  v_buckets jsonb;
  v_files bigint;
begin
  select pg_database_size(current_database()) into v_db;

  select coalesce(jsonb_agg(jsonb_build_object(
      'name', c.relname,
      'bytes', pg_total_relation_size(c.oid),
      'rows', c.reltuples::bigint
    ) order by pg_total_relation_size(c.oid) desc), '[]'::jsonb)
  into v_tables
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'r';

  select coalesce(jsonb_agg(jsonb_build_object(
      'name', b.name,
      'files', coalesce(o.cnt, 0),
      'bytes', coalesce(o.total, 0)
    ) order by coalesce(o.total, 0) desc), '[]'::jsonb)
  into v_buckets
  from storage.buckets b
  left join (
    select bucket_id, count(*) as cnt,
           sum((metadata->>'size')::bigint) as total
    from storage.objects
    group by bucket_id
  ) o on o.bucket_id = b.id;

  select coalesce(sum((metadata->>'size')::bigint), 0)
  into v_files
  from storage.objects;

  return jsonb_build_object(
    'at', now(),
    'dbBytes', v_db,
    'fileBytes', v_files,
    'tables', v_tables,
    'buckets', v_buckets
  );
end;
$$;
revoke execute on function get_platform_usage() from anon, authenticated;

-- ─── 6. Buckets Storage ──────────────────────────────────────────────────
-- "uploads" : public (images, vidéos, PDF publics de la médiathèque).
-- "recruitment-files" et "payment-files" : PRIVÉS (URL signées côté serveur).
-- Les limites de taille et de type MIME sont aussi imposées au niveau bucket.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
	('uploads', 'uploads', true, 52428800, null),
	('recruitment-files', 'recruitment-files', false, 20971520,
		array['image/png','image/jpeg','image/webp','application/pdf',
			'application/msword',
			'application/vnd.openxmlformats-officedocument.wordprocessingml.document']),
	('payment-files', 'payment-files', false, 5242880,
		array['image/png','image/jpeg','image/webp'])
on conflict (id) do update
	set public = excluded.public,
	    file_size_limit = excluded.file_size_limit,
	    allowed_mime_types = excluded.allowed_mime_types;

-- Aucune policy storage : la clé service contourne le RLS. Les objets des
-- buckets privés ne sont accessibles que par URL signée générée côté serveur.


-- >>>>>>>>>>>>>>>>>>>>>>>> 0013_grants_identity.sql <<<<<<<<<<<<<<<<<<<<<<<<

-- BLUE — phase 7, migration 0013
-- 1) Droits du rôle service_role sur le schéma public (les tables créées via
--    l'éditeur SQL n'héritent pas toujours des privilèges par défaut).
-- 2) Colonnes identity : passage en "generated by default" pour permettre les
--    insertions d'identifiants explicites pendant la migration de données.
-- 3) Le bucket "media" (remplacé par "uploads") n'est PAS supprimé ici : la
--    suppression directe de storage.buckets est interdite en SQL — le script
--    de transfert le retire via l'API Storage.
-- 4) reset_identity_sequences() : recale les séquences après insertion d'ids
--    explicites. migration_write_probe() : test d'écriture annulé pour le
--    --dry-run du script de transfert.
-- Idempotent. Tout est réservé à la clé service_role.

-- ─── 1. Privilèges service_role ────────────────────────────────────────────
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

alter default privileges in schema public
  grant all on tables to service_role;
alter default privileges in schema public
  grant all on sequences to service_role;
alter default privileges in schema public
  grant execute on functions to service_role;

-- ─── 2. Identity → generated by default ────────────────────────────────────
alter table volunteer_of_month   alter column id set generated by default;
alter table registrations        alter column id set generated by default;
alter table quiz_results         alter column id set generated by default;
alter table certificate_requests alter column id set generated by default;
alter table chat_messages        alter column id set generated by default;

-- ─── 3. Bucket "media" (0004) ──────────────────────────────────────────────
-- La suppression directe de storage.buckets est interdite en SQL par Supabase.
-- Le bucket "media" (remplacé par "uploads") est retiré via l'API Storage :
-- le script de transfert appelle sb.storage.deleteBucket('media') et ignore
-- l'erreur s'il n'existe pas. À défaut : Dashboard → Storage → supprimer.

-- ─── 4. Fonctions utilitaires (service_role uniquement) ────────────────────
-- Recale chaque séquence identity du schéma public sur max(id) + 1.
create or replace function reset_identity_sequences()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
begin
  for r in
    select c.relname as tbl, a.attname as col,
           pg_get_serial_sequence(c.oid::regclass::text, a.attname) as seq
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    join pg_attribute a on a.attrelid = c.oid
    where n.nspname = 'public' and c.relkind = 'r'
      and a.attidentity in ('a', 'd')
      and a.attnum > 0 and not a.attisdropped
  loop
    if r.seq is not null then
      execute format(
        'select setval(%L, coalesce((select max(%I) from %I), 0) + 1, false)',
        r.seq, r.col, r.tbl
      );
    end if;
  end loop;
end;
$$;

-- Test d'écriture annulé : vérifie les privilèges INSERT/UPDATE/DELETE sur une
-- table via une transaction roll-backée (erreur volontaire), sans rien écrire.
-- security invoker : exécutée avec les droits de l'appelant (service_role),
-- le test d'écriture est donc réel — un security definer testerait les
-- droits du propriétaire de la fonction, pas les siens.
create or replace function migration_write_probe(p_table text)
returns boolean
language plpgsql
security invoker
set search_path = public
as $$
begin
  if not exists (
    select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = p_table and c.relkind = 'r'
  ) then
    raise exception 'table inconnue : %', p_table;
  end if;
  -- L'exception volontaire annule la sous-transaction : l'INSERT est tenté
  -- (donc le privilège est réellement vérifié) puis annulé.
  begin
    execute format('insert into %I default values', p_table);
    raise exception '__probe_rollback__';
  exception
    when raise_exception then
      return true;
    when insufficient_privilege then
      return false;
    when others then
      -- Contrainte/schéma : le privilège INSERT existe, l'insert a échoué pour
      -- une autre raison — acceptable pour un test de droits.
      return true;
  end;
  return false;
end;
$$;

revoke all on function reset_identity_sequences() from public, anon, authenticated;
revoke all on function migration_write_probe(text) from public, anon, authenticated;
grant execute on function reset_identity_sequences() to service_role;
grant execute on function migration_write_probe(text) to service_role;


-- >>>>>>>>>>>>>>>>>>>>>>>> 0014_rate_limit_threshold.sql <<<<<<<<<<<<<<<<<<<<<<<<

-- BLUE — phase 7, migration 0014
-- Alignement du seuil check_rate_limit sur le pilote local : la lecture
-- (p_inc = 0) bloque dès que le compteur atteint le max ; l'incrément
-- (p_inc > 0) signale le dépassement. Avant, la lecture utilisait '>' pour
-- les deux cas → une tentative de trop était autorisée avant le blocage.

create or replace function check_rate_limit(p_key text, p_max integer, p_window integer, p_inc integer default 1)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
  v_start timestamptz;
begin
  insert into rate_limits (key, window_start, count)
  values (p_key, now(), least(p_inc, 1))
  on conflict (key) do update
    set window_start = case
          when rate_limits.window_start + make_interval(secs => p_window) < now()
          then now()
          else rate_limits.window_start
        end,
        count = case
          when rate_limits.window_start + make_interval(secs => p_window) < now()
          then least(p_inc, 1)
          else rate_limits.count + p_inc
        end
  returning count, window_start into v_count, v_start;

  -- Purge opportuniste des entrées expirées (1 chance sur 50).
  if random() < 0.02 then
    delete from rate_limits where window_start < now() - interval '1 day';
  end if;

  return jsonb_build_object(
    'over', case when p_inc > 0 then v_count > p_max else v_count >= p_max end,
    'retryAfter', greatest(0, extract(epoch from (v_start + make_interval(secs => p_window) - now()))::integer)
  );
end;
$$;
revoke execute on function check_rate_limit(text, integer, integer, integer) from anon, authenticated;
grant execute on function check_rate_limit(text, integer, integer, integer) to service_role;
