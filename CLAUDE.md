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

1. **Admin** : `includes/admin-page-builder.php` affiche la metabox du builder. Il génère le HTML admin de chaque bloc (`Block::getHTML()` inclut le `admin.php` du bloc) et passe au JS, via `wp_localize_script` (objet `php`), la bibliothèque de blocs, les blocs de la page, les options et le rôle de l'utilisateur. `assets/js/page-builder.js` (version enfant prioritaire si elle existe) construit l'interface et le JSON de la page.
2. **Sauvegarde** : le JSON est placé dans le champ caché `_page_blocks` (`#blocks_data`), puis enregistré d'un seul tenant dans la postmeta `_page_blocks` (hook `save_post`, `functions.php`). L'AJAX sert à des besoins ponctuels (ex. `obwp_get_attachment_ids`).
3. **Front** : `page.php` lit `_page_blocks`, récupère la bibliothèque via `obwp_get_library()`, puis appelle `renderFrontend()` sur chaque bloc, récursivement pour les enfants. Le rendu passe par Timber/Twig (`templates/base.twig`, `templates/blocks/<type>/view.twig`).

### Structure d'un bloc

`templates/blocks/<type>/` :
- `<Type>.php` : classe qui étend la classe abstraite `Block` (`templates/blocks/Block.php`) et implémente `renderFrontend()`. Nom de fichier = nom de classe = `ucfirst(<type>)`.
- `config.json` : `block_type`, `display_name`, `fields`, `layouts`, `options`, et éventuellement `requires` (vendors JS).
- `admin.php` : formulaire admin du bloc.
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
- **Multilingue** : les valeurs sont indexées par langue (`{ "fr": "...", "en": "..." }`), avec le helper `obwp_get_current_lang()`. La langue est stockée en session via `?lang=` (hook `init`). Les champs non traduits sont listés dans le tableau `staticFields` de `page-builder.js`. `data-field-trad="notrad"` ne fonctionne que sur les boutons `.add-field` (lu par `addFieldBtn()`), pas sur les inputs statiques.
- **CSS personnalisé** : `##` dans `custom_css` est remplacé par `#<id du bloc>`, et le tout est injecté dans `wp_head` via `collect_blocks_css()` (`page.php`). Le `custom_css` inline historique et le CSS avancé par sélecteur doivent rester dans des champs séparés.
- **Mises à jour du thème** : `includes/theme-updater.php` (plugin-update-checker) met à jour les sites clients depuis la branche `master` de GitHub, en se basant sur la `Version` de `style.css`. Ne change pas la version sans demande. `vendor/` (Timber via Composer) est versionné dans le repo.

## Pièges connus

- **Noms de classes globaux** : `class_exists()` déclenche aussi les autoloaders des autres plugins. Si un plugin définit une classe du même nom qu'un bloc, c'est elle qui est instanciée à la place du bloc. C'est déjà arrivé avec `Container` (Jetpack Autoloader, puis MailPoet) et ça donne la fatale `Call to undefined method Container::renderFrontend()` dans `page.php`. Voir « Chantier en cours ».
- N'entoure pas une déclaration de fonction d'un `function_exists()` : ça empêche le hoisting PHP et provoque des fatales « undefined function ».
- `render_block_context()` (`page.php`) et `Block::getHTML()` utilisent `ob_start()`, donc un `var_dump()` y est avalé. Utilise `error_log(print_r($x, true))`, avec `WP_DEBUG`, `WP_DEBUG_LOG => true` et `WP_DEBUG_DISPLAY => false`.
- Dans les constructeurs de blocs, résous les chemins avec `__DIR__`.
- TinyMCE dans l'admin : charge-le avec `wp_enqueue_editor()` dans `admin_enqueue_scripts`. Ne le désenregistre jamais globalement, ça casse le builder. Les boutons d'alignement déclenchent `NodeChange` / `ExecCommand`, pas `change` : écoute les deux.
- Embla est en **v8** : `scrollSnapList()`, `scrollTo()`, `scrollPrev()`, `scrollNext()`, `selectedScrollSnap()`, `slideNodes()`. Les noms de la doc v9 diffèrent.
- Migrations : Better Search Replace rate les URL contenues dans le JSON en postmeta. Il faut faire un `REPLACE()` en SQL via phpMyAdmin. En local, les `guid` peuvent pointer vers la prod et faire échouer `attachment_url_to_postid()`.
- LiteSpeed Cache laisse ses règles dans `.htaccess` après désactivation : il faut les retirer à la main.
- Cache Hostinger (ex. maticadeflor.fr) : le bouton « Vider le cache » du hPanel ne suffit pas toujours. Le plugin Clear Cache Everywhere (bouton dans la barre d'admin) fonctionne.

## Chantier en cours : préfixer les classes de blocs

Décision prise : préfixer toutes les classes de blocs par `OBWP_` (ex. `Container` → `OBWP_Container`) pour éviter les collisions avec les plugins.

- Adapter `obwp_scan_blocks_directory()` (`functions.php`) : le nom de classe devient `'OBWP_' . ucfirst($block_name)`. Aujourd'hui, la même variable sert aussi à construire le nom du fichier (`<Type>.php`). **À valider avec Kilian** : garder `<Type>.php` en séparant nom de fichier et nom de classe, ou renommer les fichiers.
- Renommer les déclarations dans tous les blocs du parent, dans le modèle `empty (block template)` et dans les blocs des thèmes enfants clients, dont une partie est hors de ce repo (ex. container, acces, button, buttonTwice, carousel, hero, iconInfos, louisa, maps, rousselongeBtn, rousselongeHeader, rousselongeTitle, textGallery).
- **Ne renomme ni les dossiers ni les `block_type`.**
- **Attention au déploiement** : le parent se met à jour automatiquement depuis `master`. Un thème enfant qui garde l'ancien nom (`Hero` au lieu de `OBWP_Hero`) verra sa surcharge ignorée. Il faut donc mettre à jour les enfants en même temps, ou prévoir une compatibilité temporaire. **À décider avec Kilian.**
- À trancher aussi : la classe abstraite `Block` porte également un nom générique.

## Dette connue (ne pas corriger sans demande)

- Warning `session_start(): Session cannot be started after headers have already been sent` (`functions.php`, hook `init`, vers la ligne 226).
- Notices « wp_enqueue_style/script was called incorrectly » (handles `post-template` et `contact-form-matica` sur maticadeflor.fr) : des assets sont enregistrés en dehors de `wp_enqueue_scripts`.

## Environnement et workflow

- Dev : Local WP. Prod : Hostinger (hPanel, SFTP via Forklift), quelques anciens sites chez Nuxit.
- Code : Git/GitHub. Base de données : WP Migrate ou All-in-One WP Migration, et nettoyage des URL en SQL si besoin.
- Debug : `error_log()` vers `debug.log`, console du navigateur, onglet Réseau pour le chargement des assets, `ReflectionClass` pour trouver d'où vient une classe.
- Dépendances : Timber 2 (Composer). ACF et The SEO Framework sur certains sites.

## Sites clients

- **maticadeflor.fr** : Hostinger, thème enfant `openbuilderWP-matica`, plugin maison Agenda Matica. MailPoet est prévu pour les newsletters, mais reste désactivé tant que le chantier `OBWP_` n'est pas fait.
- **rousselonge-vivant.fr** : thème enfant `openbuilderWP-rousselonge`, avec un formulaire public de création d'articles (TinyMCE en front, nonce, `wp_kses_post()` + `wp_unslash()`).
- **Site d'Ariane Le Fournis** (mezzo-soprano) : thème enfant `openbuilderWP-ariane`.
