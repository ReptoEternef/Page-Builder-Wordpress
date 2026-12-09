# OBWP — Open Builder WP

Thème WordPress maison (Timber/Twig) qui remplace Elementor sur les sites clients de Kilian. Sur les pages, il remplace Gutenberg par un page builder à blocs : le client ne voit que des champs de contenu et ne peut pas casser la mise en page.

Kilian est le seul développeur. Le thème est **en production** sur plusieurs sites clients.

## Règles de travail (prioritaires)

- Réponds en français.
- **Périmètre strict** : fais ce qui est demandé, rien de plus. Pas d'amélioration, de refactor, de fonctionnalité ou de « bonne pratique » non demandés. Si tu repères autre chose à corriger, signale-le en une ligne à la fin, sans le faire.
- Si une demande est ambiguë, pose la question avant de coder.
- **Ne jamais écrire de script** (bash, PHP ponctuel, migration, SQL…) sans d'abord proposer l'option et attendre l'accord de Kilian.
- Modifications ciblées : touche le minimum de lignes, ne réécris pas un fichier entier. Dans les explications, montre les extraits modifiés avec leur emplacement.
- **Git** : pas de commit ni de push sans demande explicite. Un push sur `master` part en production (voir « Mises à jour du thème »).
- Une partie du code vit hors de ce repo : thèmes enfants des clients, plugins maison (Agenda Matica, plugin d'agenda Nightshade). Ne suppose pas que le repo montre tout, et demande quand un élément manque.
- `fonctionnalités.txt` est une liste d'idées : n'en implémente rien sans demande.

## Architecture

### Flux de données

1. **Admin** : `includes/admin-page-builder.php` affiche la metabox du builder. Il génère le HTML admin de chaque bloc (`OBWP_Block::getHTML()` inclut le `admin.php` du bloc) et passe au JS, via `wp_localize_script` (objet `php`), la bibliothèque de blocs, les blocs de la page, les options et le rôle de l'utilisateur. `assets/js/page-builder.js` (version enfant prioritaire si elle existe) construit l'interface et le JSON de la page.
2. **Sauvegarde** : le JSON est placé dans le champ caché `_page_blocks` (`#blocks_data`), puis enregistré d'un seul tenant dans la postmeta `_page_blocks` (hook `save_post`, `functions.php`). L'AJAX sert à des besoins ponctuels (ex. `obwp_get_attachment_ids`).
   - **Version du format** : la constante `OBWP_BLOCKS_FORMAT` est enregistrée à chaque sauvegarde dans la postmeta `_page_blocks_version` (absente = format 1). Le JSON lui-même ne change pas de forme. Toute lecture passe par `obwp_get_blocks_in_page()`, qui applique les migrations de `obwp_get_blocks_migrations()` (clé N = conversion du format N-1 vers N). Pour changer le format des données : incrémenter la constante et ajouter la migration, ne jamais lire `_page_blocks` en direct.
   - **Historique** : `_page_blocks` et `_page_blocks_version` sont déclarées avec `revisions_enabled` (WP 6.4+), donc copiées dans chaque révision WordPress et restaurées avec elle. À la restauration, `obwp_enforce_builder_caps()` est réappliqué par rapport aux blocs d'avant, et une révision antérieure à l'historique (sans `_page_blocks`) ne vide pas la page. L'écran « Comparer » affiche une ligne « Blocs de la page » (`obwp_blocks_to_text()`, filtre `wp_get_revision_ui_diff`).
   - **Bloc masqué** : bouton œil de l'en-tête (droit `obwp_manage_blocks`), clé `"hidden": true` au niveau du bloc (comme `label`, pas de changement de format). Le bloc et ses enfants restent dans le JSON mais `page.php` ne les rend pas (ni leur `custom_css`, ni leurs assets). Sans structure, `obwp_enforce_builder_caps()` garde l'arbre existant, donc l'état masqué enregistré.
3. **Front** : `page.php` lit `_page_blocks` via `obwp_get_blocks_in_page()`, récupère la bibliothèque via `obwp_get_library()`, puis appelle `renderFrontend()` sur chaque bloc, récursivement pour les enfants. Le rendu passe par Timber/Twig (`templates/base.twig`, `templates/blocks/<type>/view.twig`).

### Structure d'un bloc

`templates/blocks/<type>/` :
- `<Type>.php` : classe `OBWP_<Type>` (ex. `container/Container.php` → `OBWP_Container`) qui étend la classe abstraite `OBWP_Block` (`templates/blocks/Block.php`) et implémente `renderFrontend()`. Le préfixe `OBWP_` évite les collisions avec les plugins ; pas de compatibilité avec les anciens noms (parent 0.2.17 et thèmes enfants mis à jour ensemble).
- `config.json` : `block_type`, `display_name`, `fields`, `layouts`, `options`, et éventuellement `requires` (vendors JS). Pour le sélecteur de blocs : `category` (`text`, `media`, `layout`, `dynamic`, `advanced` ; sinon le bloc va dans « Autres »), `description` et `icon` (nom de dashicon sans `dashicons-`). Optionnel : `layout_icons` (`{ "vertical": "excerpt-view", "horizontal": "columns" }`), icône de l'en-tête et du sommaire selon la disposition choisie (`obwpBlockIconName()`). Optionnel : `gaps`, gaps (écarts) réglables entre les éléments du bloc dans l'onglet Style (`[{ "name": "gap", "label": "Gap entre titre et sous-titre" }]` ; `mode` `stack` par défaut = `margin-top` sur `selector > * + *`, ou `flex` = `gap` ; `selector` relatif au bloc, `&` = le bloc lui-même ; voir `obwp_normalize_gaps()`). Un bloc enfant qui ne les donne pas reprend ceux du parent (`obwp_set_block_picker_info()`).
- `admin.php` : formulaire admin du bloc (champs de contenu seulement : les réglages de style sont construits par le JS, voir « Onglets Contenu / Style »).
- `view.twig` : rendu front.
- `assets/css/style.css`, `assets/js/script.js` : chargés uniquement si le bloc est présent sur la page (`obwp_enqueue_blocks_assets()`).

Modèle de départ : `templates/empty (block template)/`.

**Le nom du dossier est le type de bloc enregistré dans le JSON des pages.** Renommer un dossier casse les pages existantes.

### Thème parent / thèmes enfants

- Chaque client a un thème enfant (`openbuilderWP-<client>`) qui peut surcharger ou ajouter des blocs dans son propre `templates/blocks/`. Modèle : `z_child_theme/openbuilderWP-mysite/`.
- `obwp_scan_blocks_directory()` charge les blocs de l'enfant **avant** ceux du parent. Côté parent, un bloc déjà chargé est ignoré. Cet ordre est nécessaire pour que les surcharges fonctionnent.
- Les assets sont cherchés d'abord dans l'enfant, puis dans le parent. Les handles doivent être uniques par bloc, sinon WordPress déduplique en silence.

### Autres mécanismes

- **Vendors JS** : déclarés dans `config.json` (`"requires": ["embla", "wheel-gestures"]`) et définis dans la map `$vendors` de `obwp_enqueue_blocks_assets()`. Un nouveau bloc qui utilise un vendor existant ne demande aucune modification de `functions.php`.
- **Multilingue** : les valeurs sont indexées par langue (`{ "fr": "...", "en": "..." }`), avec le helper `obwp_get_current_lang()`. La langue est stockée en session via `?lang=` (hook `init`). Un champ non traduit se déclare dans le `config.json` du bloc : une entrée de `fields` / `option_fields` peut être un objet `{ "name": "address", "trad": false }` (les noms simples restent valides). `OBWP_Block` sépare les noms (`$this->fields`) des réglages (`$this->field_settings`), et `isFieldStatic()` dans `page-builder.js` lit dans l'ordre : `config.json`, puis l'attribut `data-field-trad="notrad"`, puis le tableau global `staticFields` (ces deux derniers sont gardés en repli pour les anciens blocs). Pour un champ dynamique (`video_link_0`), c'est le réglage du nom de base (`video_link`) qui compte. Changer le statut d'un champ qui a déjà des données demande d'adapter son `view.twig` (`values.x` ou `values.x[lang]`) : l'admin lit l'ancienne forme, mais pas le front.
- **CSS personnalisé** : `##` dans `custom_css` est remplacé par `#<id du bloc>`, et le tout est injecté dans `wp_head` via `collect_blocks_css()` (`page.php`), après le CSS généré par les onglets Style. Le `custom_css` inline historique et le CSS avancé par sélecteur doivent rester dans des champs séparés. Dans l'admin, le champ est édité avec CodeMirror (`wp_enqueue_code_editor()`, réglages passés dans `window.obwpCodeEditorSettings`), initialisé seulement à l'ouverture de la section « CSS personnalisé » (`obwpInitCssEditor()`).
- **Onglets Contenu / Style** : `obwpSetupBlockTabs()` (`page-builder.js`) ajoute à chaque bloc un onglet Contenu (champs de l'`admin.php` + Disposition) et un onglet Style construit au premier clic seulement (`obwpBuildStylePane()`, sections repliables, une ouverte à la fois). Les anciens champs système (`OBWP_STYLE_FIELDS` : `layout`, `color_context`, `full-width`, `textured`, `custom_css`, `css_classes`) présents dans un `admin.php` enfant sont retirés au rendu et recréés dans l'onglet ; un champ n'y apparaît que si le bloc le déclare dans `fields` / `option_fields`, sauf `css_classes`, proposé à tout bloc qui a le div commun de `block.twig` (pas les blocs `no-wrapper`), qui pose les classes sur ce div. Après un enregistrement, l'onglet Style et sa section ouverte sont rétablis (`obwpRememberPosition()`). Les partials `templates/partials/block_options/*.php` sont vides, gardés pour les `admin.php` enfants qui les incluent encore. Valeurs ajoutées dans `values` (sans changement de `OBWP_BLOCKS_FORMAT`) :
  - `style.base` : `margin` / `padding` / `border` (épaisseurs `top`, `right`, `bottom`, `left` ; `border` a aussi `style` et `color`), `radius` (`tl`, `tr`, `br`, `bl`), chacun avec `unit` ; `shadow` (`type` `outset` / `inset`, `x`, `y`, `blur`, `spread` en px, `color`, `opacity`) ; `width` (largeur max : `value`, `unit`, `align` `left` / `center` / `right`) ; `content_width` (conteneur : posée dans la variable `--obwp-content-width`, lue par `.contained` dans `style.css`, 1200 px par défaut) ; et les gaps nommés (`{ "value": 24, "unit": "px" }`). Une ombre intérieure sur un conteneur à fond est posée sur le calque `.obwp-bg::before` (sinon l'image la cacherait). `base` = tous les écrans ; des clés `tablet` / `mobile` pourront s'ajouter à côté (`obwp_style_breakpoints()`). Nettoyé à la sauvegarde (`obwp_sanitize_blocks_style()`, schéma `obwp_style_schema()`), CSS généré par `obwp_block_style_css()` (`includes/block-style.php`). Pas d'espacements ni d'écarts pour les blocs sans conteneur HTML.
  - `border.gradient` : bordure en dégradé (`angle`, `stops` de 2 à 20 couleurs, `pos` en % facultatif), dessinée par `#id::before` évidé par un masque (la bordure reste là, transparente, pour garder la place).
  - `style.hover` (survol, tous écrans) : `border` (`color` ou `gradient`), `shadow` (ou `{ "type": "none" }`), `lift` (px), `scale` (%), `duration` (ms, 300 par défaut). Côté fond : `bg.hover` (`color`, `overlay` + `overlay_opacity`, `zoom`, `blur`). Dans l'admin : bascule Normal / Survol dans les sections Bordure et ombre et Fond (`obwpBuildStateSwitch()`), section Survol pour le mouvement et la durée. Seul ce qui ne bouge pas la mise en page est proposé au survol.
  - Dès qu'une marge interne, une bordure ou une largeur est réglée, le bloc passe en `box-sizing: border-box` (la marge interne rapproche le contenu au lieu d'élargir le bloc).
  - Couleurs (bordure, ombre, fond) : `#rrggbb`, ou `@slug` pour une couleur du thème déclarée avec le filtre `obwp_theme_colors` (`obwp_get_theme_colors()`, vide par défaut ; `value` = hexa ou `var(--x)`, `preview` = hexa pour l'aperçu dans l'admin). Le JSON garde `@slug`, la valeur CSS est résolue au rendu (`obwp_style_color_css()`).
  - `bg` (conteneur seulement) : couleur, image par ID de pièce jointe (taille, position, flou en px), overlay (couleur, opacité) et motif. Rendu par `obwp_bg_html()` (calque `.obwp-bg` en premier enfant du conteneur, classe `obwp-has-bg`) et `obwp_bg_css()`. Les motifs sont des dégradés CSS listés par `obwp_get_bg_patterns()` (filtre `obwp_bg_patterns`). L'ancienne texture (`textured`, `.dotted-texture`) a été retirée sans compatibilité.
- **Droits du builder** : deux capacités, `obwp_manage_blocks` (ajouter, déplacer, supprimer… des blocs) et `obwp_advanced_options` (champs de `obwp_get_advanced_fields()` : `custom_css`, `css_classes`, plus `style` (espacements, arrondi, bordure, ombre, gaps), plus les réglages système `layout`, `color_context` et `full-width` des blocs autres que le conteneur). Elles sont attribuées par rôle dans Options du thème > Droits (option `obwp_roles`) et ajoutées à la volée par le filtre `user_has_cap` (rien n'est écrit dans les rôles en base). Les admins (`manage_options`) les ont toujours ; par défaut (onglet jamais enregistré), aucun autre rôle ne les a. Le JS masque les boutons (`php.can_manage_blocks`, `php.can_advanced_options`), et `obwp_enforce_builder_caps()` applique les mêmes règles à la sauvegarde : sans structure, on garde l'arbre existant et on ne reprend que les valeurs et le nom personnalisé (`label`, renommage ouvert à tous), retrouvés par ID. Troisième capacité, `obwp_container_layout` : les réglages de mise en page par type (`obwp_get_layout_fields()` : disposition, pleine largeur et fond `bg` du conteneur). Sans elle, le conteneur est affiché allégé (réglages masqués) et ces valeurs sont verrouillées à la sauvegarde. Le panneau « JSON des blocs » est réservé aux admins. Quatrième capacité, `obwp_technical_blocks` : les blocs marqués `"technique": true` dans leur `config.json` (Ancre, Espace, Shortcode ; un enfant peut mettre `false`) sont, sans elle, absents du sélecteur et cachés dans l'éditeur et le sommaire (classe `obwp-hidden-block`, `obwpIsHiddenBlock()`), mais gardés à leur place dans le JSON. À la sauvegarde, `obwp_enforce_builder_caps()` les remet tels qu'enregistrés et refuse d'en ajouter (`obwp_get_technical_block_types()`). `obwp_get_implied_caps()` : « Structure des blocs » inclut tous les autres droits (pas l'inverse), accordé dans le filtre `user_has_cap` ; dans l'onglet Droits la case incluse est cochée et grisée.
- **Mises à jour du thème** : `includes/theme-updater.php` (plugin-update-checker) met à jour les sites clients depuis la branche `master` de GitHub, en se basant sur la `Version` de `style.css`. Claude passe la version lui-même à chaque release (accord de Kilian), sans commit. `vendor/` (Timber via Composer) est versionné dans le repo.

## Pièges connus

- **Noms de classes globaux** : `class_exists()` déclenche aussi les autoloaders des autres plugins. Si un plugin définit une classe du même nom qu'un bloc, c'est elle qui est instanciée à la place du bloc. C'est déjà arrivé avec `Container` (Jetpack Autoloader, puis MailPoet) et ça donne la fatale `Call to undefined method Container::renderFrontend()` dans `page.php`. Réglé en 0.2.17 par le préfixe `OBWP_` et `class_exists($class_name, false)` dans `obwp_scan_blocks_directory()`.
- Une fonction déclarée dans un `if (!function_exists())` n'est plus hoistée : elle n'existe qu'une fois le `if` exécuté. Ne l'appelle donc pas plus haut dans le même fichier. OK pour `include_block_options()` (surchargeable par un enfant, appelée seulement au rendu des `admin.php`).
- `render_block_context()` (`page.php`) et `OBWP_Block::getHTML()` utilisent `ob_start()`, donc un `var_dump()` y est avalé. Utilise `error_log(print_r($x, true))`, avec `WP_DEBUG`, `WP_DEBUG_LOG => true` et `WP_DEBUG_DISPLAY => false`.
- Dans les constructeurs de blocs, résous les chemins avec `__DIR__`.
- TinyMCE dans l'admin : charge-le avec `wp_enqueue_editor()` dans `admin_enqueue_scripts`. Ne le désenregistre jamais globalement, ça casse le builder. Les boutons d'alignement déclenchent `NodeChange` / `ExecCommand`, pas `change` : écoute les deux.
- Embla est en **v8** : `scrollSnapList()`, `scrollTo()`, `scrollPrev()`, `scrollNext()`, `selectedScrollSnap()`, `slideNodes()`. Les noms de la doc v9 diffèrent.
- Migrations : Better Search Replace rate les URL contenues dans le JSON en postmeta. Il faut faire un `REPLACE()` en SQL via phpMyAdmin. En local, les `guid` peuvent pointer vers la prod et faire échouer `attachment_url_to_postid()`.
- LiteSpeed Cache laisse ses règles dans `.htaccess` après désactivation : il faut les retirer à la main.
- Cache Hostinger (ex. maticadeflor.fr) : le bouton « Vider le cache » du hPanel ne suffit pas toujours. Le plugin Clear Cache Everywhere (bouton dans la barre d'admin) fonctionne.

## Dette connue (ne pas corriger sans demande)

- Warning `session_start(): Session cannot be started after headers have already been sent` (`functions.php`, hook `init`, vers la ligne 226).
- Notices « wp_enqueue_style/script was called incorrectly » (handles `post-template` et `contact-form-matica` sur maticadeflor.fr) : des assets sont enregistrés en dehors de `wp_enqueue_scripts`.

## Environnement et workflow

- Dev : Local WP. Prod : Hostinger (hPanel, SFTP via Forklift), quelques anciens sites chez Nuxit.
- Code : Git/GitHub. Base de données : WP Migrate ou All-in-One WP Migration, et nettoyage des URL en SQL si besoin.
- Debug : `error_log()` vers `debug.log`, console du navigateur, onglet Réseau pour le chargement des assets, `ReflectionClass` pour trouver d'où vient une classe.
- Dépendances : Timber 2 (Composer). ACF et The SEO Framework sur certains sites.

## Sites clients

- **maticadeflor.fr** : Hostinger, thème enfant `openbuilderWP-matica`, plugin maison Agenda Matica. MailPoet (newsletters) réactivé depuis la 0.2.17, formulaire via le bloc Shortcode.
- **rousselonge-vivant.fr** : thème enfant `openbuilderWP-rousselonge`, avec un formulaire public de création d'articles (TinyMCE en front, nonce, `wp_kses_post()` + `wp_unslash()`).
- **Site d'Ariane Le Fournis** (mezzo-soprano) : thème enfant `openbuilderWP-ariane`.
