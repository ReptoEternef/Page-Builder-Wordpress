// 0. Functions
// 1. Class
// 2. Init
// 3. Add block
// 4. Container block
// 5. Tiny MCE WYSIWYG
// 6. WP import images
// 7. Other options

console.log('PARENT PAGE BUILDER');

//=============================================================================================================================================================
//                                                                        0. FUNCTIONS
//=============================================================================================================================================================

// Creates a space to display the side JSON (needs sideJSON = document.getElementById('page_blocks_json'))
function displaySideJSON() {
    if (!sideJSON) return; // panneau réservé aux administrateurs
    const parent = sideJSON.children[1];
    const tempEl = document.createElement('pre');
    JSONtextEl = tempEl;
    parent.appendChild(JSONtextEl);
    JSONtextEl.id = 'JSON-text-element';
}

function refreshSideJSON(innerText) {
    if (!JSONtextEl) return; // panneau JSON absent (non-admin)

    
    //JSONtextEl.innerHTML = hiddenInput.value;
    stringifiedJSON = JSON.stringify(innerText, null, 2);
    // textContent : affiche le JSON brut, sans interpréter le HTML contenu dans les valeurs
    JSONtextEl.textContent = innerText;
    //JSONtextEl.innerHTML = stringifiedJSON;
}

function uniqueID(blockType) {
    // horodatage + aléatoire : évite les doublons (l'ancienne version ne gardait que 4-5 caractères)
    const id = blockType + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

    return id;
}

function serializeBlock(block) {
    return {
        id: block.id,
        type: block.type,
        // Nom personnalisé (admin seulement, pas affiché sur le site)
        ...(block.label ? { label: block.label } : {}),
        // Bloc masqué (bouton œil) : gardé dans la page, pas affiché sur le site (page.php)
        ...(block.hidden ? { hidden: true } : {}),
        values: (block.values && !Array.isArray(block.values)) ? block.values : {},
        children: block.unknown
            ? (block.rawChildren ?? [])
            : (block.children?.map(child => serializeBlock(child)) ?? [])
    };
}

// markChanged = false pour les mises à jour qui ne viennent pas d'une action de l'utilisateur
// (NodeChange de TinyMCE : init, clic, déplacement du curseur)
function exportPageJSON(markChanged = true) {
    scheduleOutlineRefresh();

    // Init incomplète : on ne touche plus au champ caché, la sauvegarde garde le JSON d'origine
    if (builderBroken) return hiddenInput.value;

    if (markChanged) markUnsaved();

    const output = pageRoot.children.map(child => serializeBlock(child));
    const json = JSON.stringify(output, null, 2);
    
    hiddenInput.value = json;
    return json;
}

// Modale de confirmation interne à l'admin (élément <dialog> stylé dans admin.css).
// Échap, « Annuler » ou un clic à côté = annuler. Le focus part sur « Annuler » pour qu'Entrée ne supprime pas par réflexe.
// Renvoie une Promise<boolean>.
function obwpConfirmDialog(title, message, confirmLabel) {
    return new Promise(resolve => {
        const dialog = document.createElement('dialog');
        dialog.className = 'obwp-dialog';
        dialog.innerHTML = '<div class="obwp-dialog-inner">'
            + '<h2 class="obwp-dialog-title"></h2>'
            + '<p class="obwp-dialog-message"></p>'
            + '<div class="obwp-dialog-actions">'
            + '<button type="button" class="button obwp-dialog-cancel">Annuler</button>'
            + '<button type="button" class="button obwp-dialog-confirm"></button>'
            + '</div></div>';
        dialog.querySelector('.obwp-dialog-title').textContent = title;
        dialog.querySelector('.obwp-dialog-message').textContent = message;
        dialog.querySelector('.obwp-dialog-confirm').textContent = confirmLabel;

        let confirmed = false;
        dialog.querySelector('.obwp-dialog-cancel').addEventListener('click', () => dialog.close());
        dialog.querySelector('.obwp-dialog-confirm').addEventListener('click', () => {
            confirmed = true;
            dialog.close();
        });
        // Clic sur le fond (hors du contenu) = annuler
        dialog.addEventListener('click', e => {
            if (e.target === dialog) dialog.close();
        });
        // Échap déclenche aussi 'close' (comportement natif de <dialog>)
        dialog.addEventListener('close', () => {
            dialog.remove();
            resolve(confirmed);
        });

        document.body.appendChild(dialog);
        dialog.showModal();
        dialog.querySelector('.obwp-dialog-cancel').focus();
    });
}

// Generates UI around blocks (arrows and delete)
function addUIElements(blockInstance) {

    // Flèches et suppression : capacité obwp_manage_blocks (aussi vérifié à la sauvegarde)
    if (!canManageBlocks) {
        return;
    }

    singleBlockContainer = blockInstance.DOM;

    // Flèches pour déplacer
    const arrowsContainer = document.createElement('div');
    arrowsContainer.classList.add('arrows-container');

    const upArrow = document.createElement('span');
    upArrow.innerHTML = '⇈';
    upArrow.classList.add('upArrow');
    upArrow.classList.add('prevent-select');
    //upArrow.id = index;
    upArrow.addEventListener('click', () => {
        blockInstance.moveUp();
    });
    
    const downArrow = document.createElement('span');
    downArrow.innerHTML = '⇊';
    downArrow.classList.add('downArrow');
    downArrow.classList.add('prevent-select');
    //downArrow.id = index;
    //downArrow.addEventListener('click', moveBlock);
    downArrow.addEventListener('click', () => {
        blockInstance.moveDown();
    });

    // Poignée de glisser-déposer (au-dessus des flèches)
    const dragHandle = document.createElement('button');
    dragHandle.type = 'button';
    dragHandle.className = 'obwp-drag-handle';
    dragHandle.title = 'Glisser pour déplacer le bloc';
    dragHandle.setAttribute('aria-label', 'Glisser pour déplacer le bloc');
    dragHandle.innerHTML = '<span class="dashicons dashicons-move"></span>';
    dragHandle.addEventListener('pointerdown', (e) => obwpStartDrag(e, blockInstance));

    arrowsContainer.appendChild(dragHandle);
    arrowsContainer.appendChild(upArrow);
    arrowsContainer.appendChild(downArrow);
    singleBlockContainer.insertBefore(arrowsContainer, singleBlockContainer.firstChild);

    // Points d'insertion : ligne + bouton « + » au survol de l'espace au-dessus du bloc
    // (et en dessous, seulement pour le dernier bloc de la liste, voir admin.css)
    singleBlockContainer.appendChild(createInserter(blockInstance, 'before'));
    singleBlockContainer.appendChild(createInserter(blockInstance, 'after'));

    // Colonne d'actions à droite : dupliquer, supprimer
    const actionsContainer = document.createElement('div');
    actionsContainer.classList.add('obwp-block-actions');

    // Un bloc introuvable n'est pas modifiable ici : pas de duplication
    if (!blockInstance.unknown) {
        const duplicateBtn = document.createElement('button');
        duplicateBtn.type = 'button';
        duplicateBtn.className = 'obwp-duplicate-btn';
        duplicateBtn.title = 'Dupliquer ce bloc';
        duplicateBtn.setAttribute('aria-label', 'Dupliquer ce bloc');
        duplicateBtn.innerHTML = '<span class="dashicons dashicons-admin-page"></span>';
        duplicateBtn.addEventListener('click', () => {
            revealBlock(duplicateBlock(blockInstance));
        });
        actionsContainer.appendChild(duplicateBtn);
    }

    // Bouton supprimer
    const deleteBtnContainer = document.createElement('div');
    deleteBtnContainer.classList.add('delete-btn-container');
    deleteBtnContainer.addEventListener('click', () => {
        const childCount = blockInstance.children.length;
        let message = 'Le bloc « ' + blockInstance.displayName + ' »';
        if (childCount) {
            message += ' et les ' + childCount + ' bloc(s) qu\'il contient seront retirés';
        } else {
            message += ' sera retiré';
        }
        message += ' de la page. La suppression devient définitive quand vous mettez à jour la page.';

        // Modale interne (pas confirm()) : les popups du navigateur restent réservés aux vraies alertes.
        // blockInstance.DOM et pas singleBlockContainer, qui est une variable globale (dernier bloc créé)
        const blockDOM = blockInstance.DOM;
        blockDOM.classList.add('obwp-pending-delete');
        obwpConfirmDialog('Supprimer ce bloc ?', message, 'Supprimer').then(confirmed => {
            blockDOM.classList.remove('obwp-pending-delete');
            if (confirmed) blockInstance.delete();
        });
    });

    // Créer l'icône avec Iconify
    const icon = document.createElement("span");
    icon.classList.add("iconify");
    icon.setAttribute("data-icon", "material-symbols:delete-outline"); // nom de l'icône
    icon.setAttribute("data-width", "20");
    icon.setAttribute("data-height", "20");

    // Delete Btn
    deleteBtnContainer.appendChild(icon);
    actionsContainer.appendChild(deleteBtnContainer);
    singleBlockContainer.appendChild(actionsContainer);
    //Creates a backup button in case it couldn't load Iconify
    if (icon.children.length === 0) {
        const backupDeleteBtn = document.createElement('button');
        backupDeleteBtn.innerHTML = 'X';
        icon.appendChild(backupDeleteBtn);
    }
}

// Zone d'insertion entre deux blocs. position : 'before' (au-dessus du bloc) ou 'after' (en dessous).
// L'index est calculé au moment du choix, au cas où la liste a changé entre-temps.
function createInserter(blockInstance, position) {
    const zone = document.createElement('div');
    zone.className = 'obwp-inserter obwp-inserter-' + position;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'obwp-inserter-btn';
    btn.title = 'Insérer un bloc ici';
    btn.setAttribute('aria-label', 'Insérer un bloc ici');
    btn.innerHTML = '<span class="dashicons dashicons-plus-alt2"></span>';
    btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const parent = blockInstance.parent;
        if (!parent) return;
        const targetName = parent.type === 'root' ? '' : parent.displayName;
        openBlockPicker(obwpPickHandler(parent, () => parent.children.indexOf(blockInstance) + (position === 'after' ? 1 : 0)), targetName);
    });

    zone.appendChild(btn);
    return zone;
}

// Copie brute d'un bloc et de ses enfants (pour dupliquer, copier, enregistrer comme modèle)
function obwpBlockSnapshot(blockInstance) {
    // Dernière saisie des éditeurs TinyMCE du bloc et de ses enfants
    if (window.tinymce && blockInstance.DOM) {
        tinymce.editors.forEach(editor => {
            if (editor.targetElm && editor.targetElm.dataset.blockId && blockInstance.DOM.contains(editor.targetElm)) {
                setupTinyMCE(editor);
            }
        });
    }

    const raw = structuredClone(serializeBlock(blockInstance));
    // Blocs techniques cachés : pas copiés (le serveur refuse d'en ajouter sans le droit)
    const dropHidden = node => {
        node.children = (node.children || []).filter(child => !obwpIsHiddenBlock(child));
        node.children.forEach(dropHidden);
    };
    dropHidden(raw);
    return raw;
}

// Copie d'un bloc (valeurs, champs ajoutés et blocs enfants), insérée juste en dessous, avec de nouveaux IDs
function duplicateBlock(blockInstance) {
    if (!canManageBlocks || blockInstance.unknown || !blockInstance.parent) return null;

    const raw = obwpBlockSnapshot(blockInstance);
    if (raw.label) raw.label = (raw.label + ' (copie)').slice(0, 80);
    const index = blockInstance.parent.children.indexOf(blockInstance) + 1;
    const copy = initBlocks(raw, blockInstance.parent, index, true);
    obwpRenderPreviews(copy.DOM);

    const JSON = exportPageJSON();
    refreshSideJSON(JSON);
    return copy;
}

// Le champ est-il commun à toutes les langues ? Ordre de priorité :
// 1. config.json du bloc : { "name": "address", "trad": false } (ou "trad": true pour forcer la traduction)
// 2. attribut HTML data-field-trad="notrad" (ancien système, gardé en repli)
// 3. liste globale staticFields (anciens blocs)
// Champs dynamiques (video_link_0) : on lit le réglage du nom de base (video_link).
function isFieldStatic(block, fieldName, fieldEl = null) {
    const settings = block.fieldSettings || {};
    const conf = settings[fieldName] ?? settings[String(fieldName).replace(/_\d+$/, '')];
    if (conf && typeof conf.trad === 'boolean') {
        return !conf.trad;
    }
    if (fieldEl && fieldEl.dataset && fieldEl.dataset.fieldTrad === 'notrad') {
        return true;
    }
    return staticFields.includes(fieldName);
}

// Lecture tolérante : si un champ a changé de statut (valeur simple <-> objet par langue),
// on affiche quand même l'ancienne valeur au lieu de planter ou d'afficher un champ vide
function readFieldValue(value, isStatic) {
    const isLangObject = value !== null && typeof value === 'object' && !Array.isArray(value);
    if (isLangObject) {
        return isStatic
            ? (value[selectedLang] ?? Object.values(value)[0] ?? '')
            : (value[selectedLang] ?? '');
    }
    return value ?? '';
}

// Source - https://stackoverflow.com/a
// Posted by user236139, modified by community. See post 'Timeline' for change history
// Retrieved 2025-12-08, License - CC BY-SA 3.0

function array_move(arr, old_index, new_index) {
    while (old_index < 0) {
        old_index += arr.length;
    }
    while (new_index < 0) {
        new_index += arr.length;
    }
    if (new_index >= arr.length) {
        let k = new_index - arr.length + 1;
        while (k--) {
            arr.push(undefined);
        }
    }
    arr.splice(new_index, 0, arr.splice(old_index, 1)[0]);
    return arr; // for testing purposes
};

function applyToAllBlocks(block, callback) {
    callback(block);
    if (block.children && block.children.length) {
        for (const child of block.children) {
            applyToAllBlocks(child, callback);
        }
    }
}

function findObjectByID(elementID, parentArray) {
    if (!parentArray) {        
        for (const block of pageRoot.children) {
    
            // Si c'est le bon ID → on le retourne
            if (block.id === elementID) {
                return block;
            }
    
            // Si container → recherche récursive
            if (block.type === 'container') {
                const found = findObjectByID(elementID, block);
    
                if (found) {
                    return found; // on sort direct
                }
            }
        }
    } else {
        for (const block of parentArray.children) {
    
            // Si c'est le bon ID → on le retourne
            if (block.id === elementID) {
                return block;
            }
    
            // Si container → recherche récursive
            if (block.type === 'container') {
                const found = findObjectByID(elementID, block);
    
                if (found) {
                    return found; // on sort direct
                }
            }
        }
    }

    // Rien trouvé dans cette branche
    return null;
}





//=============================================================================================================================================================
//                                                                        1. CLASS
//=============================================================================================================================================================

class Block {        
    constructor(raw) {
        this.id = raw.id ?? null;
        this.type = raw.type;
        this.values = (!raw.values || Array.isArray(raw.values))
            ? {}
            : raw.values;
        this.parent = raw.parent ?? null;
        this.children = raw.children ?? [];
        this.label = ''; // nom personnalisé, posé par initBlocks() ou le renommage
        this.hidden = false; // masqué sur le site (bouton œil), posé par initBlocks() ou obwpSetBlockHidden()

        // Bloc absent de la bibliothèque (ex. retiré du thème enfant) : on le garde tel quel
        // au lieu de planter, pour qu'il soit réenregistré intact (valeurs et enfants)
        this.unknown = !blocksLibrary.hasOwnProperty(this.type) && this.type != 'root';

        if (this.unknown) {
            console.warn("Le bloc >", this.type, "< ne fait pas partie de la librairie : il est conservé tel quel.");
            const safeType = String(this.type).replace(/[<>&"']/g, '');
            this.html = '<div class="obwp-block-admin obwp-unknown-block"><div class="obwp-block-header">'
                + '<strong class="obwp-block-title">Bloc introuvable : ' + safeType + '</strong></div>'
                + '<div class="obwp-block-body"><p>Ce type de bloc n\'existe pas dans le thème actif. '
                + 'Son contenu est conservé tel quel à l\'enregistrement, mais il ne peut pas être modifié ici.</p></div></div>';
            this.fields = [];
            this.option_fields = [];
            this.options = {};
            this.displayName = 'Bloc introuvable (' + safeType + ')';
            this.wys = [];
            this.addFieldBtns = {};
        } else if (this.type !== 'root') {
            this.html = blocksLibrary[this.type].html;
            this.fields = blocksLibrary[this.type].fields;
            this.option_fields = blocksLibrary[this.type].option_fields ?? [];
            this.options = blocksLibrary[this.type].options;
            this.displayName = blocksLibrary[this.type].display_name;
            this.wys = [];
            this.addFieldBtns = {};
            // Réglages par champ du config.json (ex. { address: { trad: false } }). PHP envoie [] quand c'est vide.
            const settings = blocksLibrary[this.type].field_settings;
            this.fieldSettings = (settings && !Array.isArray(settings)) ? settings : {};
        } else {
            // Block racine → aucune info liée à blocksLibrary
            this.html = null;
            this.fields = [];
            this.option_fields = [];
            this.displayName = 'ROOT';
        }

        this.DOM = null;
    }

    debug() {
        console.log(blocksLibrary);
    }

    render() {
        // Retourne du HTML, ou met à jour le DOM existant
        return this.html;
    }

    addChild(child, index = null) {
        child.parent = this;

        if (index === null || index >= this.children.length) {
            this.children.push(child);
        } else {
            this.children.splice(index, 0, child);
        }
    }

    /** @param {string} fieldType 
     * Input a string to choose between 'fields' or 'option_fields'
    */
    setFieldsElements(fieldType) {
        let fieldsFromDOM = {};
        this[fieldType].forEach(field => {
            const selector = '[name="' + field + '"]';
            const fieldEl = this.DOM.querySelector(selector);
            
            fieldsFromDOM[field] = fieldEl;
        });
        
        this[fieldType] = fieldsFromDOM;
    }

    // Champs dynamiques (add-field, ex. video_link_0) : réglage du nom de base dans config.json, sinon staticFields
    setFieldsTrad(field, value) {
        const fieldEl = this.fields[field] || this.option_fields[field] || undefined;
        const isStatic = isFieldStatic(this, field, fieldEl);

        // on met à jour la valeur dans le bloc correspondant
        if (!isStatic) {
            const selectedLang = langSelector.value;
            let current = this.values[field];

            // Ancienne valeur simple (champ passé de non traduit à traduit) : gardée dans la langue par défaut
            if (!current || typeof current !== 'object' || Array.isArray(current)) {
                current = (current === undefined || current === null || current === '')
                    ? {}
                    : { [langSelector.options[0].value]: current };
            }

            current[selectedLang] = value;
            this.values[field] = current;
        } else {
            this.values[field] = value;
        }
    }

    setListener() {
        this.DOM.addEventListener('input', (e) => {
            // IMPORTANT: stop event bubbling to avoid parent containers reacting to child inputs
            e.stopPropagation();

            const inputEl = e.target; // l'élément qui a changé
            const field = inputEl.name; // récupère le nom du champ
            let value;
            
            // ---- gérer les checkboxes ----
            if (inputEl.type === 'checkbox') {
                value = inputEl.checked;
            } else {
                value = inputEl.value;
            }
            // -------------------------------
            const index = this.displayOrder;

            // USELESS ? ---- RESYNC INDEX (if bloc is added, then another bloc deleted, then it desyncs index)
            if (blocksInPage[index] === undefined) {
                blocksInPage.forEach(block => {
                    block.displayOrder = syncDisplayOrder(block);
                    index = block.displayOrder;
                });
            }

            this.setFieldsTrad(field, value);


            const JSON = exportPageJSON();
            refreshSideJSON(JSON);
        })
    }

    setValues(fieldType) {
        for (const fieldName in this.values) {
            const fieldEl = this[fieldType][fieldName];
            if (!fieldEl) continue;

            const value = readFieldValue(this.values[fieldName], isFieldStatic(this, fieldName, fieldEl));

            // Checks checkboxes if they're true
            if (fieldEl.type === 'checkbox' && value === true) {
                fieldEl.checked = true;
            }
            
            // TinyMCE ?
            const editor = tinymce.get(fieldEl.id);
            if (editor) {
                setTinyContentWhenReady(editor, value);
                continue;
            }

            // Sinon field normal
            fieldEl.value = value;
        }
    }

    moveUp() {
        const parent = this.parent;
        if (!parent) return;

        const siblings = parent.children;
        const index = siblings.indexOf(this);
        // Bloc visible précédent (on saute les blocs techniques cachés)
        let target = index - 1;
        while (target >= 0 && obwpIsHiddenBlock(siblings[target])) target--;
        if (target < 0) return; // déjà en haut

        // obwpMoveBlock recharge les éditeurs TinyMCE déplacés (un iframe déplacé dans le DOM se vide)
        obwpMoveBlock(this, parent, target);
    }


    moveDown() {
        const parent = this.parent;
        if (!parent) return;
        
        const siblings = parent.children;
        const index = siblings.indexOf(this);
        // Bloc visible suivant (on saute les blocs techniques cachés)
        let next = index + 1;
        while (next < siblings.length && obwpIsHiddenBlock(siblings[next])) next++;
        if (next >= siblings.length) return; // déjà en bas

        // next + 1 : position « après le bloc suivant », comptée avant de retirer ce bloc
        obwpMoveBlock(this, parent, next + 1);
    }

    delete() {
        const parentArray = this.parent.children
        const index = parentArray.indexOf(this);
        this.DOM.remove();
        parentArray.splice(index, 1);
        const JSON = exportPageJSON();
        refreshSideJSON(JSON);
    }

    apply(callback) {
        callback(this);
        for (const child of this.children) {
            child.apply(callback);
        }
    }
}

// ---- Sommaire des blocs (metabox de la colonne de droite) et aperçu du contenu dans l'en-tête de chaque bloc ----
let obwpOutlineTimer = null;

// Regroupe les mises à jour (une frappe = un export JSON) : le sommaire est reconstruit 150 ms après la dernière
function scheduleOutlineRefresh() {
    clearTimeout(obwpOutlineTimer);
    obwpOutlineTimer = setTimeout(refreshOutline, 150);
}

function obwpStripHTML(html) {
    // DOMParser : texte brut sans exécuter de script ni charger d'image
    return new DOMParser().parseFromString(String(html), 'text/html').body.textContent || '';
}

// Bloc technique (config.json "technique": true) sans le droit « Blocs techniques » : gardé dans la page
// (et dans le JSON, à sa place), mais caché dans l'éditeur, le sommaire et le sélecteur
function obwpIsHiddenBlock(block) {
    return !canTechnicalBlocks && !!(block && blocksLibrary[block.type]?.technique);
}

// Icône du bloc (dashicon) : celle de sa disposition si le config.json en donne une ("layout_icons"), sinon "icon"
function obwpBlockIconName(block) {
    if (block.unknown) return 'warning';
    const lib = blocksLibrary[block.type] || {};
    const icons = (lib.layout_icons && !Array.isArray(lib.layout_icons)) ? lib.layout_icons : null;
    // Disposition jamais choisie : la première de la liste (celle affichée par défaut dans le menu)
    const layout = readFieldValue(block.values?.layout, true) || (lib.layouts || [])[0];
    const name = (icons && layout && icons[layout]) || lib.icon || 'screenoptions';
    return String(name).replace(/[^a-z0-9-]/gi, '');
}

// ---- Nom d'un bloc : nom personnalisé (renommage) sinon nom du type ----
function obwpBlockName(block) {
    return block.label || block.displayName;
}

function obwpBlockTitleEl(block) {
    return block.DOM ? block.DOM.querySelector(':scope > .obwp-block-admin > .obwp-block-header > .obwp-block-title') : null;
}

// En-tête : nom personnalisé + petit rappel du type (ex. « Bandeau d'accueil  Conteneur »)
function obwpRenderBlockTitle(block) {
    const title = obwpBlockTitleEl(block);
    if (!title) return;
    if (!title.dataset.defaultName) title.dataset.defaultName = title.textContent.trim();
    title.textContent = block.label || title.dataset.defaultName;

    let typeTag = title.parentElement.querySelector(':scope > .obwp-block-type');
    if (block.label) {
        if (!typeTag) {
            typeTag = document.createElement('span');
            typeTag.className = 'obwp-block-type';
            title.after(typeTag);
        }
        typeTag.textContent = block.displayName;
    } else if (typeTag) {
        typeTag.remove();
    }
}

// Applique un nouveau nom (vide = nom du type) : en-tête, sommaire et JSON
function obwpSetBlockLabel(block, value) {
    const previous = block.label;
    block.label = String(value).trim().slice(0, 80);
    obwpRenderBlockTitle(block);
    if (block.label !== previous) {
        const JSON = exportPageJSON(); // rafraîchit aussi le sommaire
        refreshSideJSON(JSON);
    }
}

// Champ de renommage : Entrée ou clic ailleurs = valider, Échap = annuler
function obwpBindRenameInput(input, onDone) {
    let done = false;
    const finish = (save) => {
        if (done) return;
        done = true;
        onDone(save, input.value);
    };
    input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.altKey) {
            e.preventDefault(); // pas d'envoi du formulaire de la page
            finish(true);
        } else if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            finish(false);
        }
    });
    input.addEventListener('blur', () => finish(true));
    input.addEventListener('click', (e) => e.stopPropagation()); // pas de repli de l'en-tête
}

// Renommage sur place dans l'en-tête du bloc
function obwpStartRename(block) {
    const title = obwpBlockTitleEl(block);
    if (!title || title.querySelector('input')) return;

    // Nom du type gardé avant de vider le titre (rétabli si on efface le nom personnalisé)
    if (!title.dataset.defaultName) title.dataset.defaultName = title.textContent.trim();

    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'obwp-rename-input';
    input.maxLength = 80;
    input.value = block.label || '';
    input.placeholder = block.displayName;
    input.setAttribute('aria-label', 'Nom du bloc');
    title.textContent = '';
    title.appendChild(input);
    input.focus();
    input.select();

    obwpBindRenameInput(input, (save, value) => {
        if (save) obwpSetBlockLabel(block, value);
        else obwpRenderBlockTitle(block);
    });
}

// Renommage depuis le sommaire : la ligne laisse place à un champ, le temps de la saisie
function obwpStartOutlineRename(block, row) {
    if (row.querySelector('.obwp-outline-rename-input')) return;
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'obwp-outline-rename-input';
    input.maxLength = 80;
    input.value = block.label || '';
    input.placeholder = block.displayName;
    input.setAttribute('aria-label', 'Nom du bloc');
    row.classList.add('obwp-outline-renaming');
    row.insertBefore(input, row.querySelector(':scope > .obwp-outline-list'));
    input.focus();
    input.select();
    obwpBindRenameInput(input, (save, value) => {
        input.remove();
        row.classList.remove('obwp-outline-renaming');
        if (save) obwpSetBlockLabel(block, value);
    });
}

// Aperçu d'un bloc : le premier champ traduisible non vide (titres, textes), dans l'ordre du config.json.
// Les champs communs à toutes les langues (liens, mise en page, réglages) sont ignorés.
// Sans texte : nombre de blocs enfants pour un conteneur, sinon rien.
function obwpBlockSummary(block) {
    if (block.unknown || block.type === 'root') return '';

    const values = block.values || {};
    const fieldNames = Array.isArray(block.fields) ? block.fields : Object.keys(block.fields || {});
    const ordered = [...fieldNames, ...Object.keys(values).filter(name => !fieldNames.includes(name))];

    for (const name of ordered) {
        const raw = values[name];
        if (raw === undefined || raw === null) continue;
        const fieldEl = (block.fields && !Array.isArray(block.fields)) ? block.fields[name] : null;
        if (isFieldStatic(block, name, fieldEl)) continue;

        // Langue affichée d'abord, sinon une autre langue (un bloc pas encore traduit reste reconnaissable)
        const candidates = (typeof raw === 'object' && !Array.isArray(raw))
            ? [raw[selectedLang], ...Object.values(raw)]
            : [raw];
        for (const value of candidates) {
            if (typeof value !== 'string') continue;
            const text = obwpStripHTML(value).replace(/\s+/g, ' ').trim();
            if (text.length > 1 && !/^(https?:|www\.|\/|#)/i.test(text)) {
                return text.length > 60 ? text.slice(0, 57) + '…' : text;
            }
        }
    }

    const count = (block.children || []).filter(child => !obwpIsHiddenBlock(child)).length;
    return count ? count + (count > 1 ? ' blocs' : ' bloc') : '';
}

function refreshOutline() {
    obwpUpdateCollapseAllBtn(); // blocs ajoutés / déplacés / supprimés
    // 1. Aperçu dans l'en-tête de chaque bloc (pratique quand il est replié)
    pageRoot.apply(block => {
        if (block.type === 'root' || !block.DOM) return;
        const header = block.DOM.querySelector(':scope > .obwp-block-admin > .obwp-block-header');
        if (!header) return;

        let summaryEl = header.querySelector(':scope > .obwp-block-summary');
        if (!summaryEl) {
            summaryEl = document.createElement('span');
            summaryEl.className = 'obwp-block-summary';
            // Après le crayon (et le type) : le crayon reste collé au nom
            const title = header.querySelector(':scope > .obwp-rename-btn') || header.querySelector(':scope > .obwp-block-type') || header.querySelector(':scope > .obwp-block-title');
            if (title) title.after(summaryEl);
            else header.prepend(summaryEl);
        }
        summaryEl.textContent = obwpBlockSummary(block);

        // Icône qui suit la disposition (vertical / horizontal)
        const iconEl = header.querySelector(':scope > .obwp-block-icon');
        if (iconEl) iconEl.className = 'dashicons dashicons-' + obwpBlockIconName(block) + ' obwp-block-icon';
    });

    // 2. Arbre du sommaire (pas pendant un glisser dans le sommaire : l'élément attrapé disparaîtrait)
    const outlineRoot = document.getElementById('obwp-outline');
    if (!outlineRoot) return;
    if ((obwpDrag && obwpDrag.mode === 'outline') || outlineRoot.querySelector('.obwp-outline-rename-input')) {
        scheduleOutlineRefresh(); // ni pendant un glisser ni pendant un renommage dans le sommaire
        return;
    }

    outlineRoot.textContent = '';
    if (!pageRoot.children.some(block => !obwpIsHiddenBlock(block))) {
        const empty = document.createElement('p');
        empty.className = 'obwp-outline-empty';
        empty.textContent = 'Aucun bloc pour l\'instant.';
        outlineRoot.appendChild(empty);
        return;
    }
    outlineRoot.appendChild(buildOutlineList(pageRoot.children));
}

function buildOutlineList(blocks) {
    const list = document.createElement('ul');
    list.className = 'obwp-outline-list';

    blocks.filter(block => !obwpIsHiddenBlock(block)).forEach(block => {
        const item = document.createElement('li');

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'obwp-outline-item';
        btn.dataset.blockId = block.id;
        if (block.hidden) btn.classList.add('obwp-outline-off'); // masqué sur le site

        const icon = document.createElement('span');
        icon.className = 'dashicons dashicons-' + obwpBlockIconName(block);

        const label = document.createElement('span');
        label.className = 'obwp-outline-label';
        const name = document.createElement('strong');
        name.textContent = obwpBlockName(block);
        if (block.label) btn.title = block.displayName;
        const summary = document.createElement('span');
        summary.className = 'obwp-outline-summary';
        summary.textContent = obwpBlockSummary(block);
        label.append(name, summary);

        btn.append(icon, label);
        btn.addEventListener('click', () => {
            if (obwpSuppressOutlineClick) return; // fin d'un glisser, pas un clic
            obwpGoToBlock(block);
        });
        // Glisser-déposer dans le sommaire : démarre après quelques pixels de mouvement (sinon c'est un clic)
        if (canManageBlocks) {
            btn.classList.add('obwp-outline-draggable');
            btn.addEventListener('pointerdown', (e) => {
                if (e.button !== 0 || obwpDrag) return;
                const startX = e.clientX;
                const startY = e.clientY;
                const stop = () => {
                    btn.removeEventListener('pointermove', onMove);
                    btn.removeEventListener('pointerup', stop);
                    btn.removeEventListener('pointercancel', stop);
                };
                const onMove = (ev) => {
                    if (Math.abs(ev.clientX - startX) + Math.abs(ev.clientY - startY) < 6) return;
                    stop();
                    obwpSuppressOutlineClick = true;
                    obwpStartDrag(ev, block, 'outline', btn);
                };
                btn.addEventListener('pointermove', onMove);
                btn.addEventListener('pointerup', stop);
                btn.addEventListener('pointercancel', stop);
            });
        }
        item.appendChild(btn);

        // Renommer depuis le sommaire (ouvert à tous, pour que chacun s'y retrouve)
        if (!block.unknown) {
            btn.classList.add('obwp-outline-renamable');
            const renameBtn = document.createElement('button');
            renameBtn.type = 'button';
            renameBtn.className = 'obwp-outline-rename-btn';
            renameBtn.title = 'Renommer ce bloc';
            renameBtn.setAttribute('aria-label', 'Renommer ce bloc');
            renameBtn.innerHTML = '<span class="dashicons dashicons-edit"></span>';
            renameBtn.addEventListener('click', () => obwpStartOutlineRename(block, item));
            item.appendChild(renameBtn);
        }

        if (!block.unknown && block.children && block.children.length) {
            item.appendChild(buildOutlineList(block.children));
        }
        list.appendChild(item);
    });

    return list;
}

// Clic dans le sommaire : défile jusqu'au bloc (sous la barre d'admin et la barre d'outils collante) et le met en évidence
function obwpGoToBlock(block) {
    if (!block.DOM) return;
    // Bloc replié ou dans un conteneur replié : on déplie le bloc et ses conteneurs parents
    let openedParent = false;
    for (let current = block; current && current.type !== 'root'; current = current.parent) {
        const currentAdmin = current.DOM && current.DOM.querySelector(':scope > .obwp-block-admin');
        if (currentAdmin && currentAdmin.classList.contains('obwp-collapsed')) {
            currentAdmin.classList.remove('obwp-collapsed');
            const body = currentAdmin.querySelector(':scope > .obwp-block-body');
            if (body) body.style.maxHeight = 'none'; // l'accordéon laisse max-height: 0 en inline
            openedParent = true;
        }
    }
    if (openedParent) {
        obwpSaveCollapsed();
        obwpUpdateCollapseAllBtn();
    }
    const top = block.DOM.getBoundingClientRect().top + window.scrollY - 120;
    window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
    block.DOM.classList.add('obwp-just-added');
    setTimeout(() => block.DOM.classList.remove('obwp-just-added'), 1600);
}

// ---- Déplacement d'un bloc (glisser-déposer et flèches) ----

// Élément du DOM où sont rangés les enfants d'un parent (racine ou conteneur)
function obwpChildrenDOM(parent) {
    return (parent.type !== 'root' && parent.DOM.querySelector('.inner-' + parent.type)) || parent.DOM;
}

function obwpIsInside(block, ancestor) {
    for (let current = block; current; current = current.parent) {
        if (current === ancestor) return true;
    }
    return false;
}

// Un iframe TinyMCE déplacé dans le DOM se recharge vide : on retire les éditeurs avant le déplacement
// (contenu gardé), puis on les recrée à l'arrivée avec le même contenu
function obwpDetachEditors(rootEl) {
    const saved = [];
    if (!window.tinymce) return saved;
    tinymce.editors.slice().forEach(editor => {
        if (editor.targetElm && rootEl.contains(editor.targetElm)) {
            saved.push({ id: editor.id, content: editor.getContent() });
            editor.remove();
        }
    });
    return saved;
}

function obwpReattachEditors(rootEl, saved) {
    if (!saved.length) return;
    initTinyFor(rootEl);
    saved.forEach(({ id, content }) => {
        let tries = 0;
        const trySet = () => {
            const editor = tinymce.get(id);
            if (editor) setTinyContentWhenReady(editor, content);
            else if (tries++ < 50) setTimeout(trySet, 30);
        };
        trySet();
    });
}

// Déplace un bloc dans newParent à la position index (comptée avant de retirer le bloc de son parent actuel)
function obwpMoveBlock(block, newParent, index) {
    if (!block || !block.parent || !newParent || obwpIsInside(newParent, block)) return false;

    const oldParent = block.parent;
    const oldIndex = oldParent.children.indexOf(block);
    if (oldParent === newParent && oldIndex < index) index--; // le retrait décale les suivants
    if (oldParent === newParent && index === oldIndex) return false;

    const editors = obwpDetachEditors(block.DOM);

    // 1. Structure logique
    oldParent.children.splice(oldIndex, 1);
    newParent.addChild(block, index);

    // 2. DOM : avant le bloc qui suit dans le nouveau parent, sinon à la fin
    const parentDOM = obwpChildrenDOM(newParent);
    const nextBlock = newParent.children[newParent.children.indexOf(block) + 1];
    if (nextBlock && nextBlock.DOM && nextBlock.DOM.parentNode === parentDOM) {
        parentDOM.insertBefore(block.DOM, nextBlock.DOM);
    } else {
        parentDOM.appendChild(block.DOM);
    }

    obwpReattachEditors(block.DOM, editors);

    const JSON = exportPageJSON();
    refreshSideJSON(JSON);
    return true;
}

// ---- Glisser-déposer : poignée sur chaque bloc, ligne bleue à l'endroit du dépôt, défilement auto près des bords ----
// Événements pointer avec capture : le glisser continue au-dessus des iframes TinyMCE. Échap annule.
// mode 'blocks' : poignée d'un bloc dans le builder ; mode 'outline' : ligne du sommaire des blocs
let obwpDrag = null;
let obwpSuppressOutlineClick = false;

function obwpStartDrag(e, block, mode = 'blocks', handle = e.currentTarget) {
    if ((mode === 'blocks' && e.button !== 0) || obwpDrag || !canManageBlocks) return;
    e.preventDefault();

    try { handle.setPointerCapture(e.pointerId); } catch (error) {}

    const chip = document.createElement('div');
    chip.className = 'obwp-drag-chip';
    const summary = obwpBlockSummary(block);
    chip.textContent = obwpBlockName(block) + (summary ? ' : ' + summary : '');

    const indicator = document.createElement('div');
    indicator.className = 'obwp-drop-indicator';
    indicator.hidden = true;

    document.body.append(chip, indicator);
    document.documentElement.classList.add('obwp-is-dragging');
    block.DOM.classList.add('obwp-dragging');
    if (mode === 'outline') handle.classList.add('obwp-dragging');

    obwpDrag = { block, handle, mode, pointerId: e.pointerId, chip, indicator, x: e.clientX, y: e.clientY, target: null, intoEl: null, raf: null };
    handle.addEventListener('pointermove', obwpDragMove);
    handle.addEventListener('pointerup', obwpDragEnd);
    handle.addEventListener('pointercancel', obwpDragCleanup);
    document.addEventListener('keydown', obwpDragKey, true);

    obwpDragMove(e);
    obwpDrag.raf = requestAnimationFrame(obwpDragFrame);
}

function obwpDragMove(e) {
    if (!obwpDrag) return;
    obwpDrag.x = e.clientX;
    obwpDrag.y = e.clientY;
    obwpDrag.chip.style.left = (e.clientX + 14) + 'px';
    obwpDrag.chip.style.top = (e.clientY + 14) + 'px';
}

// À chaque image : défilement auto près du haut / bas de l'écran, puis recalcul de l'endroit du dépôt
function obwpDragFrame() {
    if (!obwpDrag) return;
    // Sommaire : c'est sa propre liste qui défile ; builder : la page
    const outlineRoot = obwpDrag.mode === 'outline' ? document.getElementById('obwp-outline') : null;
    const box = outlineRoot ? outlineRoot.getBoundingClientRect() : null;
    const topLimit = box ? box.top + 30 : 32 + 70; // barre d'admin + marge
    const bottomLimit = box ? box.bottom - 30 : window.innerHeight - 70;
    let dy = 0;
    if (obwpDrag.y < topLimit) dy = -Math.ceil((topLimit - obwpDrag.y) / 4);
    else if (obwpDrag.y > bottomLimit) dy = Math.ceil((obwpDrag.y - bottomLimit) / 4);
    if (dy && outlineRoot) outlineRoot.scrollTop += Math.max(-15, Math.min(15, dy));
    else if (dy) window.scrollBy(0, dy);

    obwpUpdateDropTarget();
    obwpDrag.raf = requestAnimationFrame(obwpDragFrame);
}

// Position parmi les enfants d'un parent : nombre d'enfants dont le milieu est au-dessus du pointeur
function obwpTargetInParent(parent, y, rectOf = child => child.DOM && !obwpIsHiddenBlock(child) && child.DOM.getBoundingClientRect()) {
    let index = 0;
    parent.children.forEach((child, i) => {
        const rect = rectOf(child);
        if (!rect) return;
        if (rect.top + rect.height / 2 < y) index = i + 1;
    });
    return { parent, index };
}

// ---- Sommaire : lignes et cible du dépôt ----
function obwpOutlineButton(block) {
    return document.querySelector('#obwp-outline .obwp-outline-item[data-block-id="' + CSS.escape(block.id) + '"]');
}
function obwpOutlineRowRect(block) {
    const btn = obwpOutlineButton(block);
    return btn ? btn.parentElement.getBoundingClientRect() : null; // ligne + ses enfants
}

// Moitié haute d'une ligne = avant ; moitié basse = après, ou dedans (en premier) pour un conteneur.
// Espace vide du sommaire = position à la racine.
function obwpOutlineTarget(x, y, block) {
    const outlineRoot = document.getElementById('obwp-outline');
    const el = document.elementFromPoint(x, y);
    if (!el || !outlineRoot || !outlineRoot.contains(el)) return null;

    const btn = el.closest('.obwp-outline-item');
    const hovered = btn ? findObjectByID(btn.dataset.blockId) : null;
    if (!hovered) return obwpTargetInParent(pageRoot, y, obwpOutlineRowRect);
    if (obwpIsInside(hovered, block)) return null;

    const rect = btn.getBoundingClientRect();
    const upper = y < rect.top + rect.height / 2;
    const parent = hovered.parent;
    const index = parent.children.indexOf(hovered);
    if (hovered.type === 'container' && !hovered.unknown && !upper) {
        return { parent: hovered, index: 0 };
    }
    return { parent, index: upper ? index : index + 1 };
}

function obwpTargetForBlock(hovered, y) {
    const rect = hovered.DOM.getBoundingClientRect();
    const parent = hovered.parent;
    const index = parent.children.indexOf(hovered);

    // Conteneur : bord haut / bas = avant / après lui, le reste = dedans, entre ses enfants.
    // Conteneur replié (enfants masqués) : seulement avant / après lui.
    const collapsed = hovered.DOM.querySelector(':scope > .obwp-block-admin')?.classList.contains('obwp-collapsed');
    if (hovered.type === 'container' && !hovered.unknown && !collapsed) {
        const edge = Math.min(24, rect.height / 4);
        if (y < rect.top + edge) return { parent, index };
        if (y > rect.bottom - edge) return { parent, index: index + 1 };
        return obwpTargetInParent(hovered, y);
    }
    return { parent, index: y < rect.top + rect.height / 2 ? index : index + 1 };
}

function obwpUpdateDropTarget() {
    const { x, y, block, indicator, mode } = obwpDrag;
    const builder = document.getElementById('_page_blocks');
    const el = mode === 'outline' ? null : document.elementFromPoint(x, y);
    let target = mode === 'outline' ? obwpOutlineTarget(x, y, block) : null;

    if (el && builder && builder.contains(el)) {
        const item = el.closest('.block-item');
        const hovered = item ? findObjectByID(item.id) : null;
        if (hovered && !obwpIsInside(hovered, block)) {
            target = obwpTargetForBlock(hovered, y);
        } else if (!hovered) {
            target = obwpTargetInParent(pageRoot, y);
        }
    }

    // Dépôt qui ne changerait rien (juste avant / après sa place actuelle) : pas de ligne
    if (target && target.parent === block.parent) {
        const current = block.parent.children.indexOf(block);
        if (target.index === current || target.index === current + 1) target = null;
    }
    if (target && obwpIsInside(target.parent, block)) target = null;
    obwpDrag.target = target;

    // Conteneur d'arrivée encadré (dans le builder, ou sa ligne dans le sommaire)
    const intoEl = (target && target.parent.type !== 'root')
        ? (mode === 'outline' ? obwpOutlineButton(target.parent) : target.parent.DOM)
        : null;
    if (obwpDrag.intoEl !== intoEl) {
        if (obwpDrag.intoEl) obwpDrag.intoEl.classList.remove('obwp-drop-into');
        if (intoEl) intoEl.classList.add('obwp-drop-into');
        obwpDrag.intoEl = intoEl;
    }

    // Ligne de dépôt
    if (!target) {
        indicator.hidden = true;
        return;
    }
    const siblings = target.parent.children;
    const next = siblings[target.index];
    const prev = siblings[target.index - 1];
    let top, left, width;
    if (mode === 'outline') {
        const nextBtn = next && obwpOutlineButton(next);
        const prevBtn = prev && obwpOutlineButton(prev);
        if (nextBtn) {
            const rect = nextBtn.getBoundingClientRect();
            top = rect.top; left = rect.left; width = rect.width;
        } else if (prevBtn) {
            const rowRect = prevBtn.parentElement.getBoundingClientRect();
            const rect = prevBtn.getBoundingClientRect();
            top = rowRect.bottom; left = rect.left; width = rect.width;
        } else {
            // Conteneur vide : sous sa ligne, en retrait
            const rect = obwpOutlineButton(target.parent).getBoundingClientRect();
            top = rect.bottom; left = rect.left + 20; width = rect.width - 20;
        }
    } else if (next && next.DOM) {
        const rect = next.DOM.getBoundingClientRect();
        top = rect.top - 6; left = rect.left; width = rect.width;
    } else if (prev && prev.DOM) {
        const rect = prev.DOM.getBoundingClientRect();
        top = rect.bottom + 4; left = rect.left; width = rect.width;
    } else {
        // Conteneur vide : ligne en bas de sa zone
        const rect = obwpChildrenDOM(target.parent).getBoundingClientRect();
        top = rect.bottom - 10; left = rect.left + 8; width = rect.width - 16;
    }
    indicator.style.top = top + 'px';
    indicator.style.left = left + 'px';
    indicator.style.width = width + 'px';
    indicator.hidden = false;
}

function obwpDragEnd() {
    if (!obwpDrag) return;
    const { block, target } = obwpDrag;
    obwpDragCleanup();
    setTimeout(() => { obwpSuppressOutlineClick = false; }, 50); // après le clic qui suit le relâchement
    if (target && obwpMoveBlock(block, target.parent, target.index)) {
        block.DOM.classList.add('obwp-just-added');
        setTimeout(() => block.DOM.classList.remove('obwp-just-added'), 1600);
    }
}

function obwpDragKey(e) {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    obwpDragCleanup();
}

function obwpDragCleanup() {
    if (!obwpDrag) return;
    const { handle, pointerId, chip, indicator, block, intoEl, raf } = obwpDrag;
    cancelAnimationFrame(raf);
    handle.removeEventListener('pointermove', obwpDragMove);
    handle.removeEventListener('pointerup', obwpDragEnd);
    handle.removeEventListener('pointercancel', obwpDragCleanup);
    document.removeEventListener('keydown', obwpDragKey, true);
    try { handle.releasePointerCapture(pointerId); } catch (error) {}
    chip.remove();
    indicator.remove();
    if (intoEl) intoEl.classList.remove('obwp-drop-into');
    block.DOM.classList.remove('obwp-dragging');
    handle.classList.remove('obwp-dragging');
    document.documentElement.classList.remove('obwp-is-dragging');
    obwpDrag = null;
    setTimeout(() => { obwpSuppressOutlineClick = false; }, 50);
}

//=============================================================================================================================================================
//                                                                        2. INIT
//=============================================================================================================================================================

const blocksLibrary = php.blocksLibrary; // Object
let phpPageBlocks = php.pageBlocks; // Array[Objects]
const blocksInPage = []; // Main Array to store added blocks

let JSONtextEl;
const hiddenInput = document.getElementById('blocks_data');
const originalPageJSON = hiddenInput.value; // JSON tel qu'enregistré, rétabli si l'init échoue
let builderBroken = false;
const usedBlockIDs = new Set();
let builderReady = false;       // passe à true une fois les blocs de la page chargés
let hasUnsavedChanges = false;  // modifications du builder pas encore enregistrées
// Enregistrement en cours : à l'envoi du formulaire, TinyMCE sauvegarde ses éditeurs et déclenche 'change',
// ce qui remettait hasUnsavedChanges à true juste après qu'on l'a effacé (alerte en enregistrant au clavier)
let obwpSubmitting = false;

function markUnsaved() {
    if (builderReady && !builderBroken && !obwpSubmitting) hasUnsavedChanges = true;
    obwpUpdateUnsavedBadge();
}

// Point « Non enregistré » de la barre d'outils
function obwpUpdateUnsavedBadge() {
    const badge = document.querySelector('.obwp-unsaved-badge');
    if (badge) badge.hidden = !hasUnsavedChanges;
}

// Alerte du navigateur si on quitte la page avec des modifications du builder non enregistrées.
// WordPress ne surveille que le titre et l'éditeur classique (absent des pages), pas les blocs.
window.addEventListener('beforeunload', (e) => {
    if (!hasUnsavedChanges || obwpSubmitting) return;
    e.preventDefault();
    e.returnValue = '';
});

// Publier / Mettre à jour / Enregistrer le brouillon : plus d'alerte.
// (L'aperçu soumet le formulaire via jQuery, sans événement submit natif : l'alerte reste active, c'est voulu.)
document.getElementById('post')?.addEventListener('submit', (e) => {
    // Renommage en cours (ex. Alt+Entrée dans le champ du nom) : validé avant l'export
    document.querySelectorAll('.obwp-rename-input').forEach(input => input.blur());
    obwpSubmitting = true;
    const wasDirty = hasUnsavedChanges;
    // Envoi annulé par un autre script (validation...) : on rétablit la protection
    setTimeout(() => {
        if (e.defaultPrevented) {
            obwpSubmitting = false;
            hasUnsavedChanges = hasUnsavedChanges || wasDirty;
            obwpUpdateUnsavedBadge();
        }
    }, 0);

    // Dernière synchro de tous les éditeurs du builder juste avant l'envoi : le JSON enregistré n'est jamais en retard
    if (window.tinymce && !builderBroken) {
        tinymce.editors.forEach(editor => {
            if (editor.targetElm && editor.targetElm.dataset.blockId) setupTinyMCE(editor);
        });
        exportPageJSON(false);
    }
    hasUnsavedChanges = false;
    obwpUpdateUnsavedBadge();
    obwpRememberPosition();
});

// Raccourci d'enregistrement, partout dans la page (champs et TinyMCE compris) : Alt+Entrée ou Cmd/Ctrl+S.
// Brouillon / en attente : « Enregistrer le brouillon » (pour ne jamais publier par accident), sinon « Mettre à jour ».
function obwpSaveShortcut(e) {
    const isAltEnter = e.altKey && !e.metaKey && !e.ctrlKey && e.key === 'Enter';
    const isCmdS = (e.metaKey || e.ctrlKey) && !e.altKey && (e.key === 's' || e.key === 'S');
    if (!isAltEnter && !isCmdS) return;

    e.preventDefault();
    const saveDraftBtn = document.getElementById('save-post');
    const publishBtn = document.getElementById('publish');
    const target = (saveDraftBtn && saveDraftBtn.offsetParent !== null) ? saveDraftBtn : publishBtn;
    if (target && !target.disabled) target.click();
}
document.addEventListener('keydown', obwpSaveShortcut, true);

// Retour au même endroit après l'enregistrement : on note le premier bloc visible (et son décalage),
// plus les blocs repliés, puis on les rétablit au rechargement. Repère par bloc plutôt que par scrollY,
// parce que le bandeau « Page mise à jour » de WordPress décale toute la page.
const OBWP_RESTORE_KEY = 'obwp_restore_' + (document.getElementById('post_ID')?.value || '');
const obwpTinyInits = []; // promesses d'init TinyMCE : la hauteur de la page n'est juste qu'après

function obwpRememberPosition() {
    try {
        const items = Array.from(document.querySelectorAll('#_page_blocks .block-item'));
        const anchor = items.find(el => el.getBoundingClientRect().top >= 0)
            || items.find(el => el.getBoundingClientRect().bottom > 0);
        const collapsed = Array.from(document.querySelectorAll('#_page_blocks .obwp-block-admin.obwp-collapsed'))
            .map(el => el.closest('.block-item')?.id)
            .filter(Boolean);

        // Blocs dont l'onglet Style est affiché, avec la section ouverte
        const styleTabs = Array.from(document.querySelectorAll('#_page_blocks .obwp-pane-style:not([hidden])'))
            .map(pane => ({
                id: pane.closest('.block-item')?.id,
                section: pane.querySelector(':scope > details.obwp-style-section[open]')?.dataset.section || null,
            }))
            .filter(tab => tab.id);

        sessionStorage.setItem(OBWP_RESTORE_KEY, JSON.stringify({
            time: Date.now(),
            scrollY: window.scrollY,
            anchorId: anchor ? anchor.id : null,
            anchorTop: anchor ? anchor.getBoundingClientRect().top : 0,
            collapsed,
            styleTabs
        }));
    } catch (error) {
        // sessionStorage indisponible : on recharge simplement en haut de page
    }
}

// Blocs repliés mémorisés par page (dans ce navigateur) : on retrouve la page comme on l'a laissée
const OBWP_COLLAPSED_KEY = 'obwp_collapsed_' + (document.getElementById('post_ID')?.value || '');

function obwpSaveCollapsed() {
    try {
        const ids = Array.from(document.querySelectorAll('#_page_blocks .obwp-block-admin.obwp-collapsed'))
            .map(el => el.closest('.block-item')?.id)
            .filter(Boolean);
        localStorage.setItem(OBWP_COLLAPSED_KEY, JSON.stringify(ids));
    } catch (error) {}
}

function obwpRestoreCollapsed() {
    try {
        const ids = JSON.parse(localStorage.getItem(OBWP_COLLAPSED_KEY) || '[]');
        ids.forEach(id => {
            const blockAdmin = document.getElementById(id)?.querySelector(':scope > .obwp-block-admin');
            if (blockAdmin) blockAdmin.classList.add('obwp-collapsed');
        });
    } catch (error) {}
}

// Clic sur un en-tête (géré par block-accordion.js) : on enregistre le nouvel état juste après
document.querySelector('#_page_blocks .inside')?.addEventListener('click', (e) => {
    if (!e.target.closest('.obwp-block-header')) return;
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
    setTimeout(() => {
        obwpSaveCollapsed();
        obwpUpdateCollapseAllBtn();
    }, 0);
});

function obwpRestorePosition() {
    let saved = null;
    try {
        saved = JSON.parse(sessionStorage.getItem(OBWP_RESTORE_KEY));
        sessionStorage.removeItem(OBWP_RESTORE_KEY);
    } catch (error) {
        return;
    }
    if (!saved || Date.now() - saved.time > 5 * 60 * 1000) return;

    (saved.collapsed || []).forEach(id => {
        const blockAdmin = document.getElementById(id)?.querySelector(':scope > .obwp-block-admin');
        if (blockAdmin) blockAdmin.classList.add('obwp-collapsed');
    });

    // Onglet Style rouvert, sur la même section (avant de calculer la position : la hauteur change)
    (saved.styleTabs || []).forEach(({ id, section }) => {
        const item = document.getElementById(id);
        if (!item) return;
        const own = selector => Array.from(item.querySelectorAll(selector)).find(el => el.closest('.block-item') === item);
        const tabBtn = own('.obwp-tab[data-tab="style"]');
        if (!tabBtn) return;
        tabBtn.click();
        const details = section ? own('.obwp-pane-style > details.obwp-style-section[data-section="' + CSS.escape(section) + '"]') : null;
        if (details && !details.open) details.open = true;
    });

    Promise.allSettled(obwpTinyInits).then(() => {
        setTimeout(() => {
            const anchor = saved.anchorId ? document.getElementById(saved.anchorId) : null;
            const y = anchor
                ? anchor.getBoundingClientRect().top + window.scrollY - saved.anchorTop
                : saved.scrollY;
            window.scrollTo(0, Math.max(0, y));
        }, 150);
    });
}

const sideJSON = document.getElementById('page_blocks_json');
const addBlockBtn = document.getElementById('add_block_btn');
const rootContainer = document.querySelector('#_page_blocks .inside');
const blockTypeSelector = document.getElementById('block-type-selector');
const langSelector = document.getElementById('lang-selector');

if (!langSelector.selectedOptions[0]) {alert("Langues missing ! Go in Appearance > Options du thème to start creating languages.")};
let selectedLang = langSelector.selectedOptions[0].value;

const debugBtn = document.getElementById('debug_btn');

// Fields we dont want translation to affect
let staticFields = ['custom_css', 'color_context', 'blocks','layout', 'height', 'width', 'full-width', "display_desc", "display",
    'object_position', 'object_fit', 'alignment', 'link', 'dimension_unit', 'custom_post_type', 'anchor_id', 'shortcode', 'display_capt',
    'width_unit', 'height_unit', 'display_overlay', 'isDownloadable', 'btn_link', 'btn_text', 'display_btn', 'image'];
let obwpOptions;
let userRole;
// Droits (capacités obwp_manage_blocks / obwp_advanced_options, réglées dans Options du thème > Droits)
let canManageBlocks = false;
let canAdvancedOptions = false;
let canTechnicalBlocks = false;
let canContainerLayout = false;

const pageRoot = new Block({
    type: 'root',
    id: 'root',
    DOM: {},
    children: []
});


// ---- Mode sombre du builder : bouton dans la barre d'outils, choix mémorisé dans ce navigateur ----
// (la classe est déjà posée dans le <head> par functions.php, pour éviter un flash blanc)
const OBWP_DARK_KEY = 'obwp_builder_dark';

// Zone d'écriture TinyMCE (iframe) : la classe est posée sur le html et le body de l'iframe, styles dans OBWP_TINY_DARK_STYLE
function obwpApplyDarkModeToEditor(editor, dark) {
    const doc = editor.getDoc && editor.getDoc();
    if (!doc || !doc.body) return;
    doc.documentElement.classList.toggle('obwp-dark', dark);
    doc.body.classList.toggle('obwp-dark', dark);
}

const OBWP_TINY_DARK_STYLE = 'html.obwp-dark, html.obwp-dark body { background: #1d2327; color: #f0f0f1; }'
    + ' html.obwp-dark a { color: #72aee6; }';

// Texte coloré en foncé avec la palette (ex. « dark text ») : illisible sur fond sombre.
// On lui met un fond clair, par une feuille de style propre à l'iframe qui cible la couleur
// (ex. [style*="color: #1a1e31"]) : affichage seulement, le contenu enregistré n'est pas modifié.
function obwpRefreshDarkTextRules(editor) {
    const doc = editor.getDoc && editor.getDoc();
    if (!doc || !doc.body) return;

    const rules = new Set();
    doc.body.querySelectorAll('[style*="color"]').forEach(el => {
        const match = (el.getAttribute('style') || '').match(/(?:^|;)\s*(color\s*:\s*[^;]+?)\s*(?:;|$)/i);
        if (!match) return;
        const rgb = (doc.defaultView.getComputedStyle(el).color.match(/[\d.]+/g) || []).map(Number);
        if (rgb.length < 3) return;
        const [r, g, b] = rgb.slice(0, 3).map(v => {
            v /= 255;
            return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
        });
        if (0.2126 * r + 0.7152 * g + 0.0722 * b < 0.18) {
            rules.add('html.obwp-dark [style*="' + match[1].replace(/["\\]/g, '') + '"]');
        }
    });

    let styleEl = doc.getElementById('obwp-dark-text');
    if (!styleEl) {
        styleEl = doc.createElement('style');
        styleEl.id = 'obwp-dark-text';
        doc.head.appendChild(styleEl);
    }
    styleEl.textContent = rules.size
        ? Array.from(rules).join(', ') + ' { background-color: rgba(240, 240, 241, 0.92); box-shadow: 0 0 0 2px rgba(240, 240, 241, 0.92); border-radius: 2px; }'
        : '';
}

function obwpApplyDarkMode(dark) {
    document.documentElement.classList.toggle('obwp-dark', dark);
    if (window.tinymce) {
        tinymce.editors.forEach(editor => {
            if (editor.targetElm && editor.targetElm.dataset.blockId) obwpApplyDarkModeToEditor(editor, dark);
        });
    }
    const toggle = document.querySelector('.obwp-theme-toggle');
    if (toggle) {
        // Icône seule : soleil en mode sombre (revenir au clair), lune en mode clair
        toggle.innerHTML = dark
            ? '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="12" cy="12" r="4.5" fill="currentColor"/><g stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8"/></g></svg>'
            : '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M20.5 14.6A8.5 8.5 0 0 1 9.4 3.5a8.5 8.5 0 1 0 11.1 11.1z"/></svg>';
        const label = dark ? 'Passer en mode clair' : 'Passer en mode sombre';
        toggle.title = label;
        toggle.setAttribute('aria-label', label);
        toggle.setAttribute('aria-pressed', dark ? 'true' : 'false');
    }
}

function initDarkModeToggle() {
    let dark = false;
    try { dark = localStorage.getItem(OBWP_DARK_KEY) === '1'; } catch (error) {}

    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'obwp-theme-toggle';
    toggle.addEventListener('click', () => {
        const next = !document.documentElement.classList.contains('obwp-dark');
        try { localStorage.setItem(OBWP_DARK_KEY, next ? '1' : '0'); } catch (error) {}
        obwpApplyDarkMode(next);
    });
    addBlockBtn.parentElement.appendChild(toggle);
    obwpApplyDarkMode(dark);
}

// Rappel du raccourci d'enregistrement dans la barre d'outils (touches du Mac ou de Windows)
function initSaveHint() {
    const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
    const hint = document.createElement('span');
    hint.className = 'obwp-save-hint';
    hint.innerHTML = '<kbd>' + (isMac ? '⌥' : 'Alt') + '</kbd> + <kbd>Entrée</kbd> pour enregistrer';
    addBlockBtn.parentElement.appendChild(hint);
}

// ---- Barre d'outils : Tout replier / déplier, pastilles de langue, point « Non enregistré » ----
function obwpAllBlockAdmins() {
    return Array.from(document.querySelectorAll('#_page_blocks .block-item:not(.obwp-hidden-block) > .obwp-block-admin'));
}

function obwpUpdateCollapseAllBtn() {
    const btn = document.querySelector('.obwp-collapse-all');
    if (!btn) return;
    const admins = obwpAllBlockAdmins();
    const anyOpen = admins.some(el => !el.classList.contains('obwp-collapsed'));
    btn.innerHTML = '<span class="dashicons dashicons-' + (anyOpen ? 'editor-contract' : 'editor-expand') + '"></span> '
        + (anyOpen ? 'Tout replier' : 'Tout déplier');
    btn.dataset.action = anyOpen ? 'collapse' : 'expand';
    btn.hidden = admins.length === 0;
}

function initToolbar() {
    const toolbar = addBlockBtn.parentElement;

    // Tout replier / tout déplier (état mémorisé comme un repli à la main)
    const collapseBtn = document.createElement('button');
    collapseBtn.type = 'button';
    collapseBtn.className = 'obwp-collapse-all';
    collapseBtn.addEventListener('click', () => {
        const collapse = collapseBtn.dataset.action === 'collapse';
        obwpAllBlockAdmins().forEach(el => {
            el.classList.toggle('obwp-collapsed', collapse);
            // block-accordion.js laisse un max-height en ligne après une animation : on le retire en dépliant
            const body = el.querySelector(':scope > .obwp-block-body');
            if (body && !collapse) body.style.maxHeight = 'none';
        });
        obwpSaveCollapsed();
        obwpUpdateCollapseAllBtn();
    });
    addBlockBtn.after(collapseBtn);

    // Langues : pastilles à la place de la liste déroulante (gardée cachée, c'est elle que lit le builder)
    const options = Array.from(langSelector.options);
    langSelector.style.display = 'none';
    if (options.length > 1) {
        const pills = document.createElement('div');
        pills.className = 'obwp-lang-pills';
        pills.setAttribute('role', 'group');
        pills.setAttribute('aria-label', 'Langue');
        options.forEach(option => {
            const pill = document.createElement('button');
            pill.type = 'button';
            pill.className = 'obwp-lang-pill';
            pill.textContent = option.textContent.trim().toUpperCase();
            pill.dataset.lang = option.value;
            pill.addEventListener('click', () => {
                if (langSelector.value === option.value) return;
                langSelector.value = option.value;
                langSelector.dispatchEvent(new Event('change'));
            });
            pills.appendChild(pill);
        });
        const syncPills = () => pills.querySelectorAll('.obwp-lang-pill').forEach(pill => {
            const active = pill.dataset.lang === langSelector.value;
            pill.classList.toggle('is-active', active);
            pill.setAttribute('aria-pressed', active ? 'true' : 'false');
        });
        langSelector.addEventListener('change', syncPills);
        syncPills();
        collapseBtn.after(pills);
    }

    // Point « Non enregistré » (poussé à droite, avant le rappel du raccourci)
    const badge = document.createElement('span');
    badge.className = 'obwp-unsaved-badge';
    badge.textContent = 'Non enregistré';
    badge.title = 'Des modifications ne sont pas encore enregistrées';
    badge.hidden = true;
    toolbar.appendChild(badge);
}

function initPageBuilder() {
    obwpOptions = php.obwp_options;
    initToolbar();
    initSaveHint();
    initDarkModeToggle();
    pageRoot.DOM = rootContainer;
    userRole = php.user_role;
    canManageBlocks = !!php.can_manage_blocks;
    canAdvancedOptions = !!php.can_advanced_options;
    canTechnicalBlocks = !!php.can_technical_blocks;
    canContainerLayout = !!php.can_container_layout;

    // L'ancienne liste déroulante est remplacée par le sélecteur de blocs (openBlockPicker)
    blockTypeSelector.parentElement.style.display = 'none';
    // Sans droit de structure : pas de bouton d'ajout dans la barre d'outils
    if (!canManageBlocks) {
        addBlockBtn.style.display = 'none';
    }

    displaySideJSON();
    
    try {
        phpPageBlocks.forEach((block, index) => {
            initBlocks(block, pageRoot);
        });
    } catch (error) {
        // Une page chargée à moitié serait réenregistrée à moitié : on bloque l'export
        // et on remet le JSON d'origine dans le champ caché
        builderBroken = true;
        hiddenInput.value = originalPageJSON;
        console.error('OBWP : erreur au chargement des blocs, la sauvegarde gardera le contenu existant.', error);

        const notice = document.createElement('div');
        notice.className = 'notice notice-error obwp-builder-error';
        notice.innerHTML = '<p><strong>Erreur au chargement des blocs.</strong> Les modifications faites ici ne seront pas enregistrées : '
            + 'le contenu existant de la page est conservé. Détails dans la console du navigateur.</p>';
        rootContainer.prepend(notice);
    }

    const JSON = exportPageJSON();
    refreshSideJSON(JSON);
    builderReady = true;
}

// index : position dans le parent (null = à la fin). freshIDs : nouveaux IDs pour tout l'arbre (duplication).
function initBlocks(block, parent, index = null, freshIDs = false) {
    const values = block.values;

    // Garder l'ID enregistré (les id HTML du front restent stables), sauf s'il manque ou est déjà pris
    let savedID = (!freshIDs && typeof block.id === 'string' && block.id) ? block.id : null;
    if (savedID && usedBlockIDs.has(savedID)) {
        savedID = null;
    }
    const initBlock = addBlock(parent, block.type, index, savedID);
    usedBlockIDs.add(initBlock.id);

    if (typeof block.label === 'string' && block.label.trim()) {
        initBlock.label = block.label.trim().slice(0, 80);
        obwpRenderBlockTitle(initBlock);
    }
    if (block.hidden === true) {
        obwpSetBlockHidden(initBlock, true, false);
    }

    initBlock.values =(!values || Array.isArray(values))
        ? {}
        : structuredClone(values);

    // Bloc inconnu : enfants conservés bruts, réexportés tels quels par serializeBlock()
    if (initBlock.unknown) {
        initBlock.rawChildren = structuredClone(block.children ?? []);
        return initBlock;
    }

    initBlock.setValues('fields');
    initBlock.setValues('option_fields');
    addFieldBtn(initBlock);

    for (const children of block.children ?? []) {
        initBlocks(children, initBlock, null, freshIDs);
    }
    return initBlock;
}

document.addEventListener('DOMContentLoaded', () => {
    // Sommaire toujours juste sous « Publier », quel que soit l'ordre des panneaux mémorisé par WordPress
    const outlineBox = document.getElementById('obwp_outline');
    const publishBox = document.getElementById('submitdiv');
    if (outlineBox && publishBox && publishBox.nextElementSibling !== outlineBox) {
        publishBox.after(outlineBox);
    }

    initPageBuilder();
    obwpRestoreCollapsed();
    obwpUpdateCollapseAllBtn();
    initTinyFor(pageRoot.DOM);
    obwpRestorePosition();
});


langSelector.addEventListener('change', () => {
    selectedLang = langSelector.selectedOptions[0].value;
    scheduleOutlineRefresh(); // aperçus du sommaire et des en-têtes dans la nouvelle langue
    
    // Mettre à jour les valeurs affichées
    pageRoot.apply(block => {
        block.setValues('fields');
        block.setValues('option_fields');
        
        // Mettre à jour aussi les dynamic fields
        for (const baseName in block.addFieldBtns) {
            const fieldData = block.addFieldBtns[baseName];
            fieldData.fields.forEach(input => {
                const fullName = input.name;
                const isTrad = !isFieldStatic(block, fullName, fieldData.btn);
                
                if (isTrad) {
                    input.value = block.values[fullName]?.[selectedLang] ?? '';
                }
            });
        }
    });
});

//=============================================================================================================================================================
//                                                                        3. ADD BLOCK
//=============================================================================================================================================================

// ---- Sélecteur de blocs : modale avec des cartes classées par catégorie (config.json : category, description, icon) ----
const OBWP_BLOCK_CATEGORIES = [
    { key: 'text',     label: 'Texte' },
    { key: 'media',    label: 'Médias' },
    { key: 'layout',   label: 'Mise en page' },
    { key: 'dynamic',  label: 'Contenu dynamique' },
    { key: 'advanced', label: 'Avancé' },
];

// Recherche sans accents ni majuscules (« video » trouve « Vidéo »)
function obwpNormalizeSearch(text) {
    return String(text || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

// onPick(pick) est appelé avec le type choisi (chaîne), ou { blocks: [...] } pour le presse-papier et les modèles
// (voir obwpPickHandler). targetName : nom du conteneur où l'on ajoute (affiché dans le titre).
function openBlockPicker(onPick, targetName = '') {
    if (!canManageBlocks) return;

    const dialog = document.createElement('dialog');
    dialog.className = 'obwp-dialog obwp-picker';
    dialog.innerHTML = '<div class="obwp-dialog-inner">'
        + '<div class="obwp-picker-head">'
        + '<h2 class="obwp-dialog-title"></h2>'
        + '<button type="button" class="obwp-picker-close" aria-label="Fermer">✕</button>'
        + '</div>'
        + '<input type="search" class="obwp-picker-search" placeholder="Rechercher un bloc ou un modèle...">'
        + '<div class="obwp-picker-list"></div>'
        + '<p class="obwp-picker-empty" hidden>Aucun bloc ne correspond à cette recherche.</p>'
        + '</div>';
    dialog.querySelector('.obwp-dialog-title').textContent = targetName
        ? 'Ajouter un bloc dans « ' + targetName + ' »'
        : 'Ajouter un bloc';

    // Regroupement par catégorie ; un bloc sans catégorie connue (ex. bloc d'un thème enfant) va dans « Autres »
    const groups = OBWP_BLOCK_CATEGORIES.map(category => ({ ...category, blocks: [] }));
    const others = { key: 'other', label: 'Autres', blocks: [] };
    Object.values(blocksLibrary).filter(block => canTechnicalBlocks || !block.technique).forEach(block => {
        (groups.find(group => group.key === block.category) || others).blocks.push(block);
    });

    const list = dialog.querySelector('.obwp-picker-list');
    // Presse-papier (bloc copié sur une page de ce site) et modèles enregistrés, en tête de liste
    obwpPickerReuseSections(dialog, list, onPick);

    [...groups, others].filter(group => group.blocks.length).forEach(group => {
        group.blocks.sort((a, b) => String(a.display_name).localeCompare(String(b.display_name), 'fr'));

        const section = document.createElement('section');
        section.className = 'obwp-picker-group';
        const heading = document.createElement('h3');
        heading.textContent = group.label;
        const grid = document.createElement('div');
        grid.className = 'obwp-picker-grid';

        group.blocks.forEach(block => {
            const card = obwpPickerCard(block.icon, block.display_name, block.description || '', () => {
                dialog.close();
                onPick(block.type);
            });
            card.dataset.search = obwpNormalizeSearch(block.display_name + ' ' + (block.description || '') + ' ' + block.type);
            grid.appendChild(card);
        });

        section.append(heading, grid);
        list.appendChild(section);
    });

    // Recherche : filtre les cartes, cache les catégories vides
    const search = dialog.querySelector('.obwp-picker-search');
    search.addEventListener('input', () => {
        const query = obwpNormalizeSearch(search.value.trim());
        let total = 0;
        dialog.querySelectorAll('.obwp-picker-group').forEach(section => {
            let visible = 0;
            // Carte, ou carte de modèle avec ses boutons (data-search sur l'enveloppe)
            section.querySelectorAll('.obwp-picker-grid > [data-search]').forEach(card => {
                const show = !query || card.dataset.search.includes(query);
                card.hidden = !show;
                if (show) visible++;
            });
            section.hidden = !visible;
            total += visible;
        });
        dialog.querySelector('.obwp-picker-empty').hidden = total > 0;
    });
    // Entrée dans la recherche : ajoute le premier résultat
    search.addEventListener('keydown', e => {
        if (e.key !== 'Enter' || e.altKey || e.metaKey || e.ctrlKey) return;
        e.preventDefault();
        const first = dialog.querySelector('.obwp-picker-grid > [data-search]:not([hidden])');
        if (first) (first.matches('.obwp-picker-card') ? first : first.querySelector('.obwp-picker-card')).click();
    });
    // ⌘V / Ctrl+V dans le sélecteur : colle des blocs copiés, y compris depuis un autre site (le presse-papier
    // du site d'origine n'est pas lisible ici). Un texte ordinaire est collé normalement dans la recherche.
    dialog.addEventListener('paste', e => {
        const data = obwpParseClipboard(e.clipboardData?.getData('text/plain') || '');
        if (!data) return;
        e.preventDefault();
        if (!obwpClipboardUsable(data)) return;
        dialog.close();
        onPick({ blocks: data.blocks });
    });

    dialog.querySelector('.obwp-picker-close').addEventListener('click', () => dialog.close());
    dialog.addEventListener('click', e => {
        if (e.target === dialog) dialog.close(); // clic à côté
    });
    dialog.addEventListener('close', () => dialog.remove()); // Échap compris

    document.body.appendChild(dialog);
    dialog.showModal();
    search.focus();
}

// Fait défiler jusqu'au bloc qui vient d'être ajouté et le met brièvement en évidence
function revealBlock(block) {
    if (!block || !block.DOM) return;
    block.DOM.scrollIntoView({ behavior: 'smooth', block: 'center' });
    block.DOM.classList.add('obwp-just-added');
    setTimeout(() => block.DOM.classList.remove('obwp-just-added'), 1600);
}


function createBlockInstance(blockType, id = null) {
    const base = blocksLibrary[blockType];

    return new Block({
        ...base,
        type: blockType,
        values: {},
        id: id || uniqueID(blockType)
    });
}

// id : ID enregistré à réutiliser (chargement de la page), sinon un nouveau est généré
function addBlock(parentBlockArray, blockType, index = null, id = null) {
    const block = createBlockInstance(blockType, id);

    // 1. structure logique
    parentBlockArray.addChild(block, index);

    
    // 2. structure visuelle
    renderBlock(block);    
    block.setFieldsElements('fields');
    block.setFieldsElements('option_fields');
    initTinyFor(block.DOM);
    addFieldBtn(block);
    // Blocs ajoutés après le chargement (ajout, insertion, duplication) : repliables comme les autres
    // (au chargement, block-accordion.js s'en charge pour toute la page)
    if (builderReady && typeof initAccordionForBlock === 'function') {
        initAccordionForBlock(block.DOM);
    }

    debugBtn?.addEventListener('click', () => {
        console.log(block);
    })


    const JSON = exportPageJSON();
    refreshSideJSON(JSON);

    return block;
}

// Bloc masqué : conservé dans le JSON (clé "hidden") mais pas affiché sur le site, atténué dans l'éditeur.
// markChanged = false au chargement de la page (l'export final est fait par initPageBuilder)
function obwpSetBlockHidden(block, hidden, markChanged = true) {
    block.hidden = !!hidden;
    if (block.DOM) {
        block.DOM.classList.toggle('obwp-block-off', block.hidden);
        const btn = block.DOM.querySelector(':scope > .obwp-block-admin > .obwp-block-header > .obwp-visibility-btn');
        if (btn) {
            const label = block.hidden ? 'Bloc masqué sur le site : cliquer pour l\'afficher' : 'Masquer ce bloc sur le site';
            btn.title = label;
            btn.setAttribute('aria-label', label);
            btn.setAttribute('aria-pressed', block.hidden ? 'true' : 'false');
            btn.innerHTML = '<span class="dashicons dashicons-' + (block.hidden ? 'hidden' : 'visibility') + '"></span>';
        }
    }
    if (markChanged) {
        const JSON = exportPageJSON();
        refreshSideJSON(JSON);
    }
}

// ---- Réutiliser des blocs : copier / coller entre pages, modèles enregistrés ----
// Un bloc copié est gardé dans le presse-papier du système (pour le coller sur un autre site avec ⌘V / Ctrl+V
// dans « Ajouter un bloc ») et dans le localStorage (proposé dans « Ajouter un bloc » sur toutes les pages du site).
// Un modèle est enregistré sur le site (includes/block-templates.php) et proposé dans « Mes modèles ».
// Coller ou insérer un modèle crée toujours une copie indépendante, avec de nouveaux IDs (comme la duplication).
const OBWP_CLIPBOARD_KEY = 'obwp_clipboard';
const OBWP_CLIPBOARD_MARK = 'obwp-blocks'; // repère du format (presse-papier et fichiers d'export)
const OBWP_FORMAT = parseInt(php.blocks_format, 10) || 1; // OBWP_BLOCKS_FORMAT côté PHP
let obwpTemplates = Array.isArray(php.block_templates) ? php.block_templates : [];

// Petit message temporaire en bas de l'écran. Dans une modale ouverte, il est affiché dedans (sinon il serait dessous).
function obwpToast(message, isError = false) {
    const toast = document.createElement('div');
    toast.className = 'obwp-toast' + (isError ? ' obwp-toast-error' : '');
    toast.setAttribute('role', 'status');
    toast.textContent = message;
    document.querySelectorAll('.obwp-toast').forEach(previous => previous.remove()); // un seul à la fois
    (document.querySelector('dialog[open]') || document.body).appendChild(toast);
    setTimeout(() => toast.classList.add('is-leaving'), isError ? 6000 : 3500);
    setTimeout(() => toast.remove(), isError ? 6400 : 3900);
}

// Bouton de la colonne d'actions d'un bloc
function obwpActionButton(className, icon, label, onClick) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'obwp-action-btn ' + className;
    btn.title = label;
    btn.setAttribute('aria-label', label);
    btn.innerHTML = '<span class="dashicons dashicons-' + icon + '"></span>';
    btn.addEventListener('click', onClick);
    return btn;
}

// Modale avec un champ texte (nom d'un modèle). Renvoie une Promise<string|null> (null = annulé).
function obwpPromptDialog(title, message, value, confirmLabel) {
    return new Promise(resolve => {
        const dialog = document.createElement('dialog');
        dialog.className = 'obwp-dialog obwp-prompt';
        dialog.innerHTML = '<form method="dialog" class="obwp-dialog-inner">'
            + '<h2 class="obwp-dialog-title"></h2>'
            + '<p class="obwp-dialog-message"></p>'
            + '<input type="text" class="obwp-prompt-input" maxlength="80" required>'
            + '<div class="obwp-dialog-actions">'
            + '<button type="button" class="button obwp-dialog-cancel">Annuler</button>'
            + '<button type="submit" class="button button-primary obwp-dialog-ok"></button>'
            + '</div></form>';
        dialog.querySelector('.obwp-dialog-title').textContent = title;
        dialog.querySelector('.obwp-dialog-message').textContent = message;
        dialog.querySelector('.obwp-dialog-ok').textContent = confirmLabel;
        const input = dialog.querySelector('.obwp-prompt-input');
        input.value = value || '';

        let result = null;
        dialog.querySelector('.obwp-dialog-cancel').addEventListener('click', () => dialog.close());
        // Pas d'envoi du formulaire de la page : method="dialog" ferme seulement la modale
        dialog.querySelector('form').addEventListener('submit', e => {
            e.preventDefault();
            e.stopPropagation();
            const name = input.value.trim();
            if (!name) return;
            result = name.slice(0, 80);
            dialog.close();
        });
        dialog.addEventListener('click', e => {
            if (e.target === dialog) dialog.close();
        });
        dialog.addEventListener('close', () => {
            dialog.remove();
            resolve(result);
        });

        document.body.appendChild(dialog);
        dialog.showModal();
        input.focus();
        input.select();
    });
}

// Nombre de blocs dans une liste brute (enfants compris)
function obwpCountBlocks(blocks) {
    return (Array.isArray(blocks) ? blocks : []).reduce((total, block) => total + 1 + obwpCountBlocks(block?.children), 0);
}

// Nom affiché d'un bloc brut (JSON) : nom personnalisé, sinon nom du type
function obwpRawBlockName(raw) {
    return (raw && typeof raw.label === 'string' && raw.label) || blocksLibrary[raw?.type]?.display_name || String(raw?.type || 'Bloc');
}

// --- Copier / coller ---
function obwpCopyBlock(blockInstance) {
    if (!canManageBlocks || blockInstance.unknown) return;
    const payload = JSON.stringify({
        [OBWP_CLIPBOARD_MARK]: 1,
        format: OBWP_FORMAT,
        site: location.host,
        date: Date.now(),
        blocks: [obwpBlockSnapshot(blockInstance)]
    });
    let stored = true;
    try {
        localStorage.setItem(OBWP_CLIPBOARD_KEY, payload);
    } catch (e) {
        stored = false; // stockage plein ou désactivé : il reste le presse-papier du système
    }
    obwpWriteClipboard(payload).then(copied => {
        if (!stored && !copied) {
            obwpToast('Impossible de copier ce bloc dans ce navigateur.', true);
            return;
        }
        obwpToast('« ' + obwpBlockName(blockInstance) + ' » copié. Collez-le avec « Ajouter un bloc », sur cette page ou une autre.');
    });
}

// Presse-papier du système. navigator.clipboard n'existe qu'en HTTPS : en local (http), repli sur execCommand.
function obwpWriteClipboard(text) {
    const fallback = () => {
        const focused = document.activeElement;
        const area = document.createElement('textarea');
        area.value = text;
        area.setAttribute('readonly', '');
        area.style.cssText = 'position:fixed;top:0;left:-9999px;opacity:0;';
        document.body.appendChild(area);
        area.select();
        let ok = false;
        try {
            ok = document.execCommand('copy');
        } catch (e) {}
        area.remove();
        focused?.focus?.();
        return ok;
    };
    if (navigator.clipboard && window.isSecureContext) {
        return navigator.clipboard.writeText(text).then(() => true, fallback);
    }
    return Promise.resolve(fallback());
}

// Texte du presse-papier -> données OBWP, ou null si ce n'est pas un copier de blocs
function obwpParseClipboard(text) {
    if (!text || text.indexOf(OBWP_CLIPBOARD_MARK) === -1) return null;
    try {
        const data = JSON.parse(text);
        return (data && data[OBWP_CLIPBOARD_MARK] === 1 && Array.isArray(data.blocks) && data.blocks.length) ? data : null;
    } catch (e) {
        return null;
    }
}

function obwpStoredClipboard() {
    try {
        return obwpParseClipboard(localStorage.getItem(OBWP_CLIPBOARD_KEY) || '');
    } catch (e) {
        return null;
    }
}

// Blocs copiés avec une autre version du format (_page_blocks_version) : refusés, les migrations sont côté PHP
function obwpClipboardUsable(data) {
    if ((parseInt(data.format, 10) || 1) === OBWP_FORMAT) return true;
    obwpToast('Ces blocs viennent d\'une autre version du thème. Mettez les deux sites à jour, puis copiez-les à nouveau.', true);
    return false;
}

// Blocs venus d'ailleurs (presse-papier, modèle) : on ne garde que les types connus de ce site et autorisés
// pour cet utilisateur. Les droits sont de toute façon réappliqués à la sauvegarde (obwp_enforce_builder_caps()).
function obwpPrepareInsert(blocks) {
    let skipped = 0;
    const clean = list => (Array.isArray(list) ? list : []).filter(node => {
        const known = node && typeof node === 'object' && typeof node.type === 'string'
            && Object.prototype.hasOwnProperty.call(blocksLibrary, node.type);
        if (!known || (!canTechnicalBlocks && blocksLibrary[node.type].technique)) {
            skipped += 1 + obwpCountBlocks(node?.children);
            return false;
        }
        node.children = clean(node.children);
        return true;
    });
    return { blocks: clean(structuredClone(blocks)), skipped };
}

// Insère des blocs bruts dans parent (à index, ou à la fin), avec de nouveaux IDs. Renvoie le premier bloc inséré.
function obwpInsertBlocks(blocks, parent, index = null) {
    if (!canManageBlocks) return null;
    const prepared = obwpPrepareInsert(blocks);
    let first = null;
    prepared.blocks.forEach((raw, i) => {
        const block = initBlocks(raw, parent, index === null ? null : index + i, true);
        obwpRenderPreviews(block.DOM);
        first = first || block;
    });
    if (prepared.skipped) {
        obwpToast(prepared.skipped + ' bloc(s) ignoré(s) : type absent de ce site, ou réservé à un autre droit.', true);
    }
    if (first) refreshSideJSON(exportPageJSON());
    return first;
}

// Callback du sélecteur de blocs : type de bloc (ajout simple) ou { blocks } (presse-papier, modèle).
// getIndex est appelé au moment du choix (la liste a pu changer entre-temps).
function obwpPickHandler(parent, getIndex = () => null) {
    return pick => revealBlock(typeof pick === 'string'
        ? addBlock(parent, pick, getIndex())
        : obwpInsertBlocks(pick.blocks, parent, getIndex()));
}

// --- Sélecteur de blocs : cartes et sections « Presse-papier » / « Mes modèles » ---
function obwpPickerCard(iconName, title, description, onClick) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'obwp-picker-card';
    const icon = document.createElement('span');
    icon.className = 'dashicons dashicons-' + String(iconName || 'screenoptions').replace(/[^a-z0-9-]/gi, '');
    const name = document.createElement('strong');
    name.textContent = title;
    const desc = document.createElement('span');
    desc.className = 'obwp-picker-desc';
    desc.textContent = description;
    card.append(icon, name, desc);
    card.addEventListener('click', onClick);
    return card;
}

function obwpPickerSection(label) {
    const section = document.createElement('section');
    section.className = 'obwp-picker-group';
    const heading = document.createElement('h3');
    heading.textContent = label;
    const grid = document.createElement('div');
    grid.className = 'obwp-picker-grid';
    section.append(heading, grid);
    return section;
}

// Description d'un ensemble de blocs : « Conteneur · 5 blocs »
function obwpBlocksSummary(blocks) {
    const first = blocks[0];
    const type = blocksLibrary[first?.type]?.display_name || String(first?.type || '');
    const count = obwpCountBlocks(blocks);
    return type + (count > 1 ? ' · ' + count + ' blocs' : '');
}

function obwpPickerReuseSections(dialog, list, onPick) {
    // Presse-papier : dernier bloc copié sur ce site
    const clip = obwpStoredClipboard();
    if (clip) {
        const section = obwpPickerSection('Presse-papier');
        const date = new Date(Number(clip.date) || Date.now());
        const sameDay = date.toDateString() === new Date().toDateString();
        const when = sameDay
            ? 'copié à ' + date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
            : 'copié le ' + date.toLocaleDateString('fr-FR');
        const first = clip.blocks[0];
        const card = obwpPickerCard('clipboard', 'Coller « ' + obwpRawBlockName(first) + ' »', obwpBlocksSummary(clip.blocks) + ', ' + when, () => {
            dialog.close();
            if (obwpClipboardUsable(clip)) onPick({ blocks: clip.blocks });
        });
        card.classList.add('obwp-picker-card-paste');
        card.dataset.search = obwpNormalizeSearch('coller presse-papier ' + obwpRawBlockName(first));
        section.querySelector('.obwp-picker-grid').appendChild(card);
        list.appendChild(section);
    }

    // Mes modèles (toujours affiché : il porte aussi l'import)
    const section = obwpPickerSection('Mes modèles');
    section.classList.add('obwp-picker-templates');
    const tools = document.createElement('div');
    tools.className = 'obwp-picker-tools';
    const exportAll = document.createElement('button');
    exportAll.type = 'button';
    exportAll.className = 'button-link';
    exportAll.textContent = 'Tout exporter';
    exportAll.addEventListener('click', () => obwpExportTemplates(obwpTemplates));
    const importBtn = document.createElement('button');
    importBtn.type = 'button';
    importBtn.className = 'button-link';
    importBtn.textContent = 'Importer';
    importBtn.addEventListener('click', () => obwpImportTemplates(() => obwpFillTemplatesGrid(dialog, section, onPick)));
    tools.append(exportAll, importBtn);
    section.querySelector('h3').appendChild(tools);
    list.appendChild(section);
    obwpFillTemplatesGrid(dialog, section, onPick);
}

// (Re)remplit la grille « Mes modèles » (aussi après renommage, suppression, import)
function obwpFillTemplatesGrid(dialog, section, onPick) {
    const grid = section.querySelector('.obwp-picker-grid');
    grid.innerHTML = '';
    section.querySelector('.obwp-picker-tools button').hidden = !obwpTemplates.length;

    if (!obwpTemplates.length) {
        const empty = document.createElement('p');
        empty.className = 'obwp-picker-hint';
        empty.textContent = 'Aucun modèle pour l\'instant. Pour en créer un, cliquez sur l\'étoile à droite d\'un bloc (un conteneur garde tous ses blocs).';
        empty.dataset.search = '';
        grid.appendChild(empty);
        return;
    }

    obwpTemplates.forEach(template => {
        const wrap = document.createElement('div');
        wrap.className = 'obwp-picker-template';
        wrap.dataset.search = obwpNormalizeSearch('modele ' + template.name + ' ' + obwpBlocksSummary(template.blocks));

        const firstType = blocksLibrary[template.blocks[0]?.type];
        const card = obwpPickerCard(firstType?.icon || 'star-filled', template.name, obwpBlocksSummary(template.blocks), () => {
            dialog.close();
            onPick({ blocks: template.blocks });
        });

        const actions = document.createElement('div');
        actions.className = 'obwp-picker-template-actions';
        actions.append(
            obwpActionButton('obwp-template-rename', 'edit', 'Renommer ce modèle', () => obwpRenameTemplate(template, () => obwpFillTemplatesGrid(dialog, section, onPick))),
            obwpActionButton('obwp-template-export', 'download', 'Exporter ce modèle (fichier à importer sur un autre site)', () => obwpExportTemplates([template])),
            obwpActionButton('obwp-template-delete', 'trash', 'Supprimer ce modèle', () => obwpDeleteTemplate(template, () => obwpFillTemplatesGrid(dialog, section, onPick)))
        );
        wrap.append(card, actions);
        grid.appendChild(wrap);
    });
}

// --- Modèles (AJAX, includes/block-templates.php) ---
async function obwpTemplateRequest(action, params = {}) {
    const body = new FormData();
    body.append('action', action);
    body.append('nonce', php.templates_nonce || '');
    Object.entries(params).forEach(([key, value]) => body.append(key, value));
    try {
        const response = await fetch(php.ajaxurl, { method: 'POST', body, credentials: 'same-origin' });
        const json = await response.json().catch(() => null);
        if (!json || !json.success) {
            throw new Error(json?.data?.message || 'erreur du serveur (' + response.status + ')');
        }
        return json.data;
    } catch (error) {
        obwpToast('Modèles : ' + error.message, true);
        return null;
    }
}

function obwpSortTemplates() {
    obwpTemplates.sort((a, b) => String(a.name).localeCompare(String(b.name), 'fr'));
}

async function obwpSaveAsTemplate(blockInstance) {
    if (!canManageBlocks || blockInstance.unknown) return;
    const raw = obwpBlockSnapshot(blockInstance);
    const name = await obwpPromptDialog(
        'Enregistrer comme modèle',
        'Le modèle sera proposé dans « Ajouter un bloc » (Mes modèles), sur toutes les pages du site. '
            + 'Chaque insertion est une copie indépendante : modifier ou supprimer le modèle ne change pas les pages où il est déjà inséré.',
        obwpBlockName(blockInstance),
        'Enregistrer'
    );
    if (!name) return;

    const existing = obwpTemplates.find(t => String(t.name).toLowerCase() === name.toLowerCase());
    if (existing) {
        const replace = await obwpConfirmDialog('Remplacer le modèle ?',
            'Un modèle s\'appelle déjà « ' + existing.name + ' ». Le remplacer par ce bloc ? Les pages où il est déjà inséré ne changent pas.',
            'Remplacer');
        if (!replace) return;
    }

    const data = await obwpTemplateRequest('obwp_save_block_template', {
        name,
        id: existing ? existing.id : 0,
        blocks: JSON.stringify([raw])
    });
    if (!data) return;
    obwpTemplates = obwpTemplates.filter(t => t.id !== data.id);
    obwpTemplates.push(data);
    obwpSortTemplates();
    obwpToast('Modèle « ' + data.name + ' » enregistré.');
}

async function obwpRenameTemplate(template, onDone) {
    const name = await obwpPromptDialog('Renommer le modèle', '', template.name, 'Renommer');
    if (!name || name === template.name) return;
    const data = await obwpTemplateRequest('obwp_rename_block_template', { id: template.id, name });
    if (!data) return;
    template.name = data.name;
    obwpSortTemplates();
    onDone();
}

async function obwpDeleteTemplate(template, onDone) {
    const confirmed = await obwpConfirmDialog('Supprimer ce modèle ?',
        'Le modèle « ' + template.name + ' » ne sera plus proposé. Les pages où il a déjà été inséré ne changent pas.',
        'Supprimer');
    if (!confirmed) return;
    const data = await obwpTemplateRequest('obwp_delete_block_template', { id: template.id });
    if (!data) return;
    obwpTemplates = obwpTemplates.filter(t => t.id !== template.id);
    onDone();
}

// Export : fichier JSON téléchargé (un modèle ou tous), à importer sur un autre site OBWP.
// Les images restent des URL du site d'origine.
function obwpExportTemplates(templates) {
    if (!templates.length) return;
    const payload = {
        [OBWP_CLIPBOARD_MARK]: 1,
        format: OBWP_FORMAT,
        site: location.host,
        date: Date.now(),
        templates: templates.map(t => ({ name: t.name, blocks: t.blocks }))
    };
    const slug = templates.length === 1
        ? obwpNormalizeSearch(templates[0].name).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'modele'
        : 'modeles-' + location.hostname.replace(/[^a-z0-9.-]/gi, '');
    const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'obwp-' + slug + '.json';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Import d'un fichier exporté. Le serveur ignore les blocs dont le type n'existe pas sur ce site.
function obwpImportTemplates(onDone) {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.addEventListener('change', async () => {
        const file = input.files[0];
        if (!file) return;
        let data = null;
        try {
            data = JSON.parse(await file.text());
        } catch (e) {}
        if (!data || data[OBWP_CLIPBOARD_MARK] !== 1 || !Array.isArray(data.templates)) {
            obwpToast('Ce fichier n\'est pas un export de modèles OBWP.', true);
            return;
        }
        if (!obwpClipboardUsable(data)) return;
        const result = await obwpTemplateRequest('obwp_import_block_templates', { templates: JSON.stringify(data.templates) });
        if (!result) return;
        result.templates.forEach(template => {
            obwpTemplates = obwpTemplates.filter(t => t.id !== template.id);
            obwpTemplates.push(template);
        });
        obwpSortTemplates();
        let message = result.templates.length + ' modèle(s) importé(s).';
        if (result.skipped) message += ' ' + result.skipped + ' bloc(s) ignoré(s) : type absent de ce site.';
        obwpToast(message, !!result.skipped);
        onDone();
    });
    input.click();
}

// ---- Onglets Contenu / Style ----
// Le admin.php d'un bloc ne contient que ses champs de contenu. La Disposition (en tête de l'onglet Contenu)
// et l'onglet Style sont construits ici, à partir du config.json du bloc (blocksLibrary).
// L'onglet Style n'est construit qu'au premier clic (rien de plus à charger tant qu'on ne l'ouvre pas).

// Champs gérés ici. Les anciens admin.php (thèmes enfants) les contiennent encore : ils sont retirés
// au rendu (leurs valeurs viennent du JSON), pour qu'il n'y ait jamais deux champs du même nom.
const OBWP_STYLE_FIELDS = ['layout', 'color_context', 'full-width', 'textured', 'custom_css', 'css_classes'];

// Noms affichés des dispositions (sinon le nom du config.json, avec une majuscule)
const OBWP_LAYOUT_LABELS = {
    default: 'Par défaut',
    vertical: 'Verticale',
    horizontal: 'Horizontale',
    separator: 'Avec séparateur',
    rounded: 'Arrondie',
    circular: 'Ronde',
    grid: 'Grille',
    reversed: 'Inversée',
    right: 'À droite',
    wrapped: 'Habillée',
    second: 'Variante 2',
    version2: 'Version 2',
};

function obwpLayoutLabel(layout) {
    return OBWP_LAYOUT_LABELS[layout] || (layout.charAt(0).toUpperCase() + layout.slice(1));
}

// Le bloc a-t-il ce champ ? config.json (fields / option_fields), ou ancien admin.php qui le contenait
function obwpBlockHasField(block, name) {
    const lib = blocksLibrary[block.type] || {};
    // Classes CSS : posées par block.twig sur le div commun, donc pour tout bloc qui en a un
    if (name === 'css_classes' && !(lib.options && lib.options['no-wrapper'])) return true;
    return (Array.isArray(lib.fields) && lib.fields.includes(name))
        || (Array.isArray(lib.option_fields) && lib.option_fields.includes(name))
        || !!(block.legacyStyleFields && block.legacyStyleFields.has(name));
}

// Mêmes règles qu'à la sauvegarde (obwp_enforce_builder_caps()) : réglages de mise en page du conteneur
// = droit « Mise en page des conteneurs », tout le reste = « Options avancées »
function obwpCanEditStyleField(block, name) {
    if (block.type === 'container' && ['layout', 'full-width', 'textured'].includes(name)) {
        return canContainerLayout;
    }
    return canAdvancedOptions;
}

// Retire d'un ancien admin.php les champs désormais construits ici (et leur cadre s'il devient vide).
// Renvoie les noms trouvés, pour proposer quand même le champ si le config.json ne le déclare pas.
function obwpRemoveLegacyStyleFields(root) {
    const found = new Set();
    const selector = OBWP_STYLE_FIELDS.map(name => '[name="' + name + '"]').join(',');
    root.querySelectorAll(selector).forEach(field => {
        found.add(field.name);
        let target = field;
        const label = field.closest('label');
        if (label && root.contains(label)) {
            target = label; // case à cocher dans son label
        } else if (field.tagName === 'SELECT' && field.parentElement && field.parentElement !== root
            && field.parentElement.children.length <= 2 && field.parentElement.querySelector(':scope > label')) {
            target = field.parentElement; // obwp_dropdown() : <div><label>…</label><select></div>
        }
        let wrapper = target.parentElement;
        target.remove();
        while (wrapper && wrapper !== root && !wrapper.children.length
            && wrapper.matches('.obwp-system-options, .obwp-advanced-options, .obwp-full-width-option')) {
            const parent = wrapper.parentElement;
            wrapper.remove();
            wrapper = parent;
        }
    });
    return found;
}

// Disposition : liste déroulante libellée, seulement s'il y a un vrai choix (au moins deux dispositions)
function obwpBuildLayoutField(block) {
    if (!obwpCanEditStyleField(block, 'layout')) return null;
    const layouts = (blocksLibrary[block.type]?.layouts || []).filter(l => typeof l === 'string' && l !== '');
    if (layouts.length < 2) return null;

    const wrap = document.createElement('div');
    wrap.className = 'obwp-layout-field';
    const select = document.createElement('select');
    select.name = 'layout';
    select.id = uniqueID('obwp-layout');
    layouts.forEach(layout => select.add(new Option(obwpLayoutLabel(layout), layout)));
    const label = document.createElement('label');
    label.htmlFor = select.id;
    label.textContent = 'Disposition';
    wrap.append(label, select);
    return wrap;
}

// Sections de l'onglet Style auxquelles ce bloc et cet utilisateur ont droit
function obwpStyleSections(block) {
    const has = name => obwpBlockHasField(block, name) && obwpCanEditStyleField(block, name);
    const sections = [];
    // Réglages de values.style (droit « Options avancées ») : appliqués au <div id> que block.twig
    // pose autour du bloc, absent des blocs « no-wrapper » (Ancre, Hero, Maps, Popup, Réseaux, Espace)
    const lib = blocksLibrary[block.type] || {};
    const styleAllowed = canAdvancedOptions && !(lib.options && lib.options['no-wrapper']);
    // Largeur : pleine largeur, largeur max du bloc, et pour le conteneur largeur de son contenu
    const widths = styleAllowed ? (block.type === 'container' ? ['width', 'content_width'] : ['width']) : [];
    const widthFields = has('full-width') ? ['full-width'] : [];
    if (widthFields.length || widths.length) sections.push({ key: 'width', label: 'Largeur', fields: widthFields, widths });
    // Alignement : des blocs dans le conteneur (values.align, droit « Mise en page des conteneurs »)
    // et du texte de chaque bloc (values.style.base.text_align, « Options avancées »)
    const alignContainer = block.type === 'container' && canContainerLayout;
    if (alignContainer || styleAllowed) {
        sections.push({ key: 'align', label: 'Alignement', fields: [], alignContainer, alignText: styleAllowed });
    }
    if (styleAllowed) {
        sections.push({ key: 'spacing', label: 'Espacements', fields: [], boxes: [
            { group: 'margin', label: 'Marge externe', keys: ['top', 'right', 'bottom', 'left'],
              captions: ['Haut', 'Droite', 'Bas', 'Gauche'], units: OBWP_UNITS_SPACING },
            { group: 'padding', label: 'Marge interne', keys: ['top', 'right', 'bottom', 'left'],
              captions: ['Haut', 'Droite', 'Bas', 'Gauche'], units: OBWP_UNITS_SPACING, min: 0 },
        ] });
        // Gaps déclarés dans le config.json du bloc ("gaps")
        const gaps = Array.isArray(lib.gaps) ? lib.gaps.filter(gap => gap && gap.name) : [];
        if (gaps.length) sections.push({ key: 'gaps', label: 'Gaps', fields: [], gaps });
        sections.push({ key: 'border', label: 'Bordure et ombre', fields: [], boxes: [
            { group: 'radius', label: 'Arrondi', keys: ['tl', 'tr', 'br', 'bl'],
              captions: ['Haut g.', 'Haut d.', 'Bas d.', 'Bas g.'], units: OBWP_UNITS_RADIUS, min: 0 },
            { group: 'border', label: 'Épaisseur de la bordure', keys: ['top', 'right', 'bottom', 'left'],
              captions: ['Haut', 'Droite', 'Bas', 'Gauche'], units: OBWP_UNITS_BORDER, min: 0, extraKeys: ['style', 'color', 'gradient'] },
        ], borderLine: true, shadow: true, hoverable: true });
    }
    if (has('color_context')) sections.push({ key: 'colors', label: 'Couleurs', fields: ['color_context'] });
    // Fond du conteneur (values.bg) : droit « Mise en page des conteneurs », comme à la sauvegarde
    if (block.type === 'container' && canContainerLayout) {
        sections.push({ key: 'background', label: 'Fond', fields: [], background: true });
    }
    // Mouvement et durée des transitions au survol
    if (styleAllowed) sections.push({ key: 'hover', label: 'Survol', fields: [], hoverMotion: true });
    const advanced = ['custom_css', 'css_classes'].filter(has);
    if (advanced.length) sections.push({ key: 'advanced', label: 'Avancé', fields: advanced });
    return sections;
}

// Un réglage de l'onglet Style est-il rempli ? (pastille sur l'onglet, visible sans l'ouvrir)
function obwpStyleHasValues(block) {
    const style = block.values?.style;
    if (style && typeof style === 'object' && ['base', 'hover', 'bp'].some(state =>
        style[state] && typeof style[state] === 'object' && Object.keys(style[state]).length)) return true;
    const bg = block.values?.bg;
    if (bg && typeof bg === 'object' && !Array.isArray(bg) && Object.keys(bg).length) return true;
    const align = block.values?.align;
    if (block.type === 'container' && align && typeof align === 'object' && !Array.isArray(align) && Object.keys(align).length) return true;
    return (block.styleSections || []).some(section => section.fields.some(name => {
        const value = readFieldValue(block.values?.[name], true);
        if (name === 'color_context') return !!value && value !== 'default';
        return value === true || (typeof value === 'string' && value.trim() !== '');
    }));
}

function obwpUpdateStyleTabDot(block) {
    if (block.styleTabBtn) block.styleTabBtn.classList.toggle('obwp-has-values', obwpStyleHasValues(block));
}

// Un champ de l'onglet Style. Chaque champ garde son name : c'est l'écouteur du bloc (setListener) qui enregistre.
function obwpBuildStyleControl(block, name) {
    const row = document.createElement('div');
    row.className = 'obwp-style-control obwp-style-control--' + name;
    let field;

    if (name === 'full-width') {
        // Deux boutons qui pilotent une case cachée (même valeur qu'avant : true / false)
        field = document.createElement('input');
        field.type = 'checkbox';
        field.name = 'full-width';
        field.hidden = true;
        const group = document.createElement('div');
        group.className = 'obwp-segmented';
        [[false, 'Contenue'], [true, 'Pleine largeur']].forEach(([value, text]) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.dataset.value = value ? '1' : '0';
            btn.textContent = text;
            btn.addEventListener('click', () => {
                if (field.checked === value) return;
                field.checked = value;
                field.dispatchEvent(new Event('input', { bubbles: true }));
                obwpSyncSegmented(group, field.checked);
            });
            group.appendChild(btn);
        });
        const hint = document.createElement('p');
        hint.className = 'obwp-style-hint';
        hint.textContent = 'Contenue : largeur maximale de 1200 px, avec l\'espace habituel autour du bloc.';
        row.append(field, group, hint);
    } else if (name === 'color_context') {
        field = document.createElement('select');
        field.name = 'color_context';
        field.id = uniqueID('obwp-colors');
        field.add(new Option('Couleurs normales', 'default'));
        field.add(new Option('Couleurs inversées', 'color-inverted'));
        const label = document.createElement('label');
        label.htmlFor = field.id;
        label.textContent = 'Contexte couleur';
        row.append(label, field);
    } else if (name === 'textured') {
        field = document.createElement('input');
        field.type = 'checkbox';
        field.name = 'textured';
        field.dataset.fieldTrad = 'notrad';
        const label = document.createElement('label');
        label.className = 'obwp-checkbox-label';
        const text = document.createElement('span');
        text.textContent = 'Texture';
        label.append(field, text);
        row.appendChild(label);
    } else if (name === 'custom_css') {
        field = document.createElement('textarea');
        field.name = 'custom_css';
        field.className = 'obwp-css-textarea';
        field.rows = 6;
        field.spellcheck = false;
        field.placeholder = '## { margin-top: 2rem; }';
        const label = document.createElement('label');
        label.textContent = 'CSS personnalisé (## = ce bloc)';
        row.append(label, field);
    } else if (name === 'css_classes') {
        field = document.createElement('input');
        field.type = 'text';
        field.name = 'css_classes';
        field.className = 'obwp-input-full';
        field.dataset.fieldTrad = 'notrad';
        field.placeholder = 'classe-1 classe-2';
        const label = document.createElement('label');
        label.textContent = 'Classes CSS (sans le point)';
        row.append(label, field);
    }
    return { row, field };
}

// ---- Réglages enregistrés dans values.style.base (espacements, arrondi) ----
// "base" = tous les écrans ; paliers d'écran dans values.style.bp.<slug> (voir plus bas).
// Nettoyés à la sauvegarde et transformés en CSS côté PHP (includes/block-style.php).
const OBWP_UNITS_SPACING = ['px', 'rem', 'em', '%', 'vh', 'vw'];
const OBWP_UNITS_RADIUS = ['px', 'rem', 'em', '%'];
const OBWP_UNITS_BORDER = ['px', 'rem', 'em'];

// Sélecteur de couleur : couleurs du thème (php.theme_colors, filtre obwp_theme_colors, vide par défaut)
// puis couleur libre. Valeur '#rrggbb' ou '@slug' (couleur du thème) ; se lit et s'écrit par .value et
// envoie 'input' comme un champ.
function obwpColorPicker(value) {
    const palette = (php.theme_colors && typeof php.theme_colors === 'object' && !Array.isArray(php.theme_colors))
        ? php.theme_colors : {};
    const isHex = v => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
    const wrap = document.createElement('span');
    wrap.className = 'obwp-color-picker';
    const native = document.createElement('input');
    native.type = 'color';
    native.title = 'Couleur libre';
    let current = '';

    // Couleur non proposée (décochée dans Options du thème > Couleurs) : pas de pastille, mais toujours lisible
    const swatches = Object.entries(palette).filter(([, color]) => !color.hidden).map(([slug, color]) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'obwp-swatch';
        btn.title = color.label || slug;
        btn.dataset.slug = slug;
        // Une variable CSS du thème n'existe pas dans l'admin : aperçu par "preview" (hexa) si donné
        const preview = isHex(color.preview) ? color.preview : (isHex(color.value) ? color.value : '');
        if (preview) btn.style.background = preview;
        else btn.classList.add('obwp-swatch--unknown');
        btn.addEventListener('click', () => {
            set('@' + slug);
            wrap.dispatchEvent(new Event('input', { bubbles: true }));
        });
        return btn;
    });

    function set(v) {
        current = typeof v === 'string' ? v : '';
        if (current.startsWith('@')) {
            const color = palette[current.slice(1)];
            const preview = color && (isHex(color.preview) ? color.preview : (isHex(color.value) ? color.value : ''));
            if (preview) native.value = preview;
        } else if (isHex(current)) {
            native.value = current;
        }
        swatches.forEach(btn => btn.classList.toggle('is-active', current === '@' + btn.dataset.slug));
    }
    // L'événement natif remonte jusqu'aux écouteurs posés sur wrap, après cette mise à jour
    native.addEventListener('input', () => set(native.value));
    Object.defineProperty(wrap, 'value', { get: () => current, set });
    set(value);
    wrap.append(...swatches, native);
    return wrap;
}

// Palette des textes (TinyMCE) : couleurs du thème proposées (Options du thème > Couleurs), en hexa.
// TinyMCE écrit la couleur telle quelle dans le texte. Sans couleur du thème : palette par défaut de TinyMCE.
function obwpTinyColorMap() {
    const palette = (php.theme_colors && typeof php.theme_colors === 'object' && !Array.isArray(php.theme_colors))
        ? php.theme_colors : {};
    const map = [];
    Object.entries(palette).forEach(([slug, color]) => {
        const hex = [color.preview, color.value].find(v => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v));
        if (hex && !color.hidden) map.push(hex.slice(1), color.label || slug);
    });
    return map.length ? map : undefined;
}

// ---- Paliers d'écran (Options du thème > Breakpoints, php.breakpoints), du plus large au plus étroit ----
// Écran 'base' = Ordi (tous les écrans). Un palier hérite de l'écran au-dessus : seules les valeurs qui changent
// sont enregistrées, dans values.style.bp.<slug> (espacements, largeur, texte, gaps, hide) et
// values.align.bp.<slug> (alignement et sens des blocs du conteneur). Un seul écran choisi pour tous les blocs.
const OBWP_BREAKPOINTS = Array.isArray(php.breakpoints) ? php.breakpoints.filter(bp => bp && typeof bp.slug === 'string') : [];
const OBWP_SCREEN_KEY = 'obwp_screen';
let obwpScreen = (() => {
    try {
        const saved = sessionStorage.getItem(OBWP_SCREEN_KEY);
        return OBWP_BREAKPOINTS.some(bp => bp.slug === saved) ? saved : 'base';
    } catch (error) {
        return 'base';
    }
})();
const obwpStylePanes = new Set(); // panneaux Style construits, mis à jour au changement d'écran

function obwpIsObject(v) {
    return !!v && typeof v === 'object' && !Array.isArray(v);
}

// Réglages d'un état : 'base', 'hover' ou l'identifiant d'un palier (values.style.bp.<slug>)
function obwpStyleState(block, state) {
    const style = block.values?.style;
    if (!obwpIsObject(style)) return {};
    const values = (state === 'base' || state === 'hover') ? style[state] : (obwpIsObject(style.bp) ? style.bp[state] : null);
    return obwpIsObject(values) ? values : {};
}

// Alignement du conteneur à cet écran : values.align (Ordi) ou values.align.bp.<slug>
function obwpAlignState(block, screen) {
    const align = obwpIsObject(block.values?.align) ? block.values.align : {};
    if (screen === 'base') return align;
    return (obwpIsObject(align.bp) && obwpIsObject(align.bp[screen])) ? align.bp[screen] : {};
}

// Écrans plus larges que screen, du plus large au plus proche ('base' d'abord)
function obwpWiderScreens(screen) {
    const out = [];
    for (const state of ['base', ...OBWP_BREAKPOINTS.map(bp => bp.slug)]) {
        if (state === screen) break;
        out.push(state);
    }
    return screen === 'base' ? [] : out;
}

// Valeur héritée à cet écran (celle des écrans plus larges), clé par clé. Une valeur simple (text_align) va dans .value.
function obwpInheritedStyle(block, group, screen) {
    const out = {};
    obwpWiderScreens(screen).forEach(state => {
        const value = obwpStyleState(block, state)[group];
        if (obwpIsObject(value)) Object.assign(out, value);
        else if (value !== undefined && value !== null) out.value = value;
    });
    return out;
}

function obwpScreenHasValues(block, screen) {
    return Object.keys(obwpStyleState(block, screen)).length > 0
        || (block.type === 'container' && Object.keys(obwpAlignState(block, screen)).length > 0);
}

function obwpScreenLabel(screen) {
    return OBWP_BREAKPOINTS.find(bp => bp.slug === screen)?.label || 'Ordi';
}

// Change l'écran réglé dans tous les onglets Style ouverts (et le garde pour cet onglet du navigateur)
function obwpSetScreen(screen) {
    obwpScreen = screen;
    try { sessionStorage.setItem(OBWP_SCREEN_KEY, screen); } catch (error) {}
    obwpStylePanes.forEach(pane => {
        if (pane.isConnected) pane.obwpApplyScreen();
        else obwpStylePanes.delete(pane); // bloc supprimé
    });
}

function obwpRefreshScreenMarks(block) {
    if (block.screenUI) block.screenUI.sync();
}

// En tête de l'onglet Style : Ordi + un bouton par palier (pastille = valeurs propres à ce palier),
// et pour un palier : sa largeur, « Masquer sur cet écran » et « Tout hériter »
function obwpBuildScreenBar(block, pane, canHide) {
    const bar = document.createElement('div');
    bar.className = 'obwp-screens';
    bar.addEventListener('input', (e) => e.stopPropagation()); // pas de name : enregistré ici
    const group = document.createElement('div');
    group.className = 'obwp-segmented obwp-screen-tabs';
    const screens = [{ slug: 'base', label: 'Ordi', icon: 'desktop', title: 'Tous les écrans' },
        ...OBWP_BREAKPOINTS.map(bp => ({ slug: bp.slug, label: bp.label, icon: bp.icon || 'smartphone', title: bp.label + ' : ' + bp.max + ' px et moins' }))];
    const buttons = screens.map(screen => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.dataset.screen = screen.slug;
        btn.title = screen.title;
        const icon = document.createElement('span');
        icon.className = 'dashicons dashicons-' + screen.icon;
        const text = document.createElement('span');
        text.textContent = screen.label;
        btn.append(icon, text);
        btn.addEventListener('click', () => obwpSetScreen(screen.slug));
        group.appendChild(btn);
        return btn;
    });

    const info = document.createElement('div');
    info.className = 'obwp-screen-info';
    const infoText = document.createElement('p');
    infoText.className = 'obwp-style-hint';
    info.appendChild(infoText);
    let hide = null;
    if (canHide) {
        const label = document.createElement('label');
        label.className = 'obwp-checkbox-label obwp-screen-hide';
        hide = document.createElement('input');
        hide.type = 'checkbox';
        hide.addEventListener('input', () => obwpSetStyleGroup(block, 'hide', hide.checked ? true : null, obwpScreen));
        const text = document.createElement('span');
        text.textContent = 'Masquer ce bloc sur cet écran';
        label.append(hide, text);
        info.appendChild(label);
    }
    const reset = document.createElement('button');
    reset.type = 'button';
    reset.className = 'button-link obwp-screen-reset';
    reset.textContent = 'Tout reprendre de l\'écran au-dessus';
    reset.addEventListener('click', async () => {
        const screen = obwpScreen;
        const ok = await obwpConfirmDialog('Réglages ' + obwpScreenLabel(screen),
            'Les réglages propres à cet écran seront retirés de ce bloc : il reprendra ceux de l\'écran au-dessus.', 'Retirer');
        if (!ok) return;
        const style = block.values?.style;
        if (obwpIsObject(style) && obwpIsObject(style.bp)) {
            delete style.bp[screen];
            if (!Object.keys(style.bp).length) delete style.bp;
            if (!Object.keys(style).length) delete block.values.style;
        }
        const align = block.values?.align;
        if (obwpIsObject(align) && obwpIsObject(align.bp)) {
            delete align.bp[screen];
            if (!Object.keys(align.bp).length) delete align.bp;
            if (!Object.keys(align).length) delete block.values.align;
        }
        refreshSideJSON(exportPageJSON());
        obwpUpdateStyleTabDot(block);
        pane.obwpApplyScreen();
    });
    info.appendChild(reset);
    bar.append(group, info);

    function sync() {
        const bp = OBWP_BREAKPOINTS.find(b => b.slug === obwpScreen);
        buttons.forEach(btn => {
            const active = btn.dataset.screen === obwpScreen;
            btn.classList.toggle('is-active', active);
            btn.setAttribute('aria-pressed', active ? 'true' : 'false');
            btn.classList.toggle('obwp-has-values', btn.dataset.screen !== 'base' && obwpScreenHasValues(block, btn.dataset.screen));
        });
        info.hidden = !bp;
        if (bp) {
            infoText.textContent = bp.label + ' : ' + bp.max + ' px et moins. Case vide = valeur de l\'écran au-dessus ; un réglage propre à cet écran est marqué en bleu.';
            if (hide) hide.checked = !!obwpStyleState(block, bp.slug).hide;
            reset.hidden = !obwpScreenHasValues(block, bp.slug);
        }
        // Réglages propres à l'écran affiché
        const state = bp ? obwpStyleState(block, bp.slug) : {};
        const align = bp ? obwpAlignState(block, bp.slug) : {};
        pane.querySelectorAll('[data-group]').forEach(row => row.classList.toggle('is-overridden', !!bp && state[row.dataset.group] !== undefined));
        pane.querySelectorAll('[data-align-key]').forEach(row => row.classList.toggle('is-overridden', !!bp && align[row.dataset.alignKey] !== undefined));
    }
    return { bar, sync };
}

function obwpGetStyleGroup(block, group, state = 'base') {
    const group_ = obwpStyleState(block, state)[group];
    return obwpIsObject(group_) ? group_ : {};
}

// data = { top: 10, …, unit: 'px' }, ou null pour retirer le groupe. Les objets vides sont retirés du JSON.
// state = 'base' (tous les écrans), 'hover' (survol) ou l'identifiant d'un palier (values.style.bp.<slug>).
// data peut aussi être un nombre (survol : lift, scale, duration), une chaîne (text_align) ou true (hide).
function obwpSetStyleGroup(block, group, data, state = 'base') {
    if (!block.values || Array.isArray(block.values)) block.values = {};
    const isObject = obwpIsObject;
    const style = isObject(block.values.style) ? block.values.style : {};
    const isBreakpoint = state !== 'base' && state !== 'hover';
    const holder = isBreakpoint ? (isObject(style.bp) ? style.bp : {}) : style;
    const base = isObject(holder[state]) ? holder[state] : {};
    if (data !== null && data !== undefined) base[group] = data;
    else delete base[group];
    if (Object.keys(base).length) holder[state] = base;
    else delete holder[state];
    if (isBreakpoint) {
        if (Object.keys(holder).length) style.bp = holder;
        else delete style.bp;
    }
    if (Object.keys(style).length) block.values.style = style;
    else delete block.values.style;

    const JSON = exportPageJSON();
    refreshSideJSON(JSON);
    obwpUpdateStyleTabDot(block);
    obwpRefreshScreenMarks(block);
}

// Quatre cases (côtés ou coins) + cadenas « lier » + unité. Pas de name sur ces champs : ils écrivent
// eux-mêmes dans values.style (l'événement est arrêté avant l'écouteur du bloc, qui lit les name).
function obwpBuildBoxControl(block, box, screen = 'base') {
    const row = document.createElement('div');
    row.className = 'obwp-style-control obwp-box-control';
    row.dataset.group = box.group;
    const title = document.createElement('span');
    title.className = 'obwp-box-title';
    title.textContent = box.label;
    const line = document.createElement('div');
    line.className = 'obwp-box-inputs';

    const saved = obwpGetStyleGroup(block, box.group, screen);
    const inherited = obwpInheritedStyle(block, box.group, screen); // palier : valeurs de l'écran au-dessus en indication
    const inputs = box.keys.map((key, i) => {
        const cell = document.createElement('label');
        cell.className = 'obwp-box-cell';
        const input = document.createElement('input');
        input.type = 'number';
        input.step = 'any';
        if (box.min !== undefined) input.min = box.min;
        input.value = (saved[key] !== undefined && saved[key] !== null) ? saved[key] : '';
        if (inherited[key] !== undefined) input.placeholder = inherited[key];
        const caption = document.createElement('span');
        caption.textContent = box.captions[i];
        cell.append(input, caption);
        line.appendChild(cell);
        return input;
    });

    // Lié par défaut, sauf si les valeurs enregistrées diffèrent
    let linked = inputs.every(input => input.value === inputs[0].value);
    const linkBtn = document.createElement('button');
    linkBtn.type = 'button';
    linkBtn.className = 'obwp-box-link';
    const syncLink = () => {
        linkBtn.classList.toggle('is-active', linked);
        linkBtn.setAttribute('aria-pressed', linked ? 'true' : 'false');
        linkBtn.title = linked ? 'Valeurs liées : cliquer pour les régler séparément' : 'Lier les quatre valeurs';
        linkBtn.innerHTML = '<span class="dashicons dashicons-' + (linked ? 'admin-links' : 'editor-unlink') + '"></span>';
    };
    syncLink();

    const unit = document.createElement('select');
    unit.className = 'obwp-box-unit';
    unit.title = 'Unité';
    box.units.forEach(u => unit.add(new Option(u, u)));
    if (box.units.includes(saved.unit)) unit.value = saved.unit;
    else if (box.units.includes(inherited.unit)) unit.value = inherited.unit;

    const commit = () => {
        const data = {};
        // Réglages du même groupe écrits par un autre contrôle (bordure : style, couleur)
        const current = obwpGetStyleGroup(block, box.group, screen);
        (box.extraKeys || []).forEach(key => { if (current[key] !== undefined) data[key] = current[key]; });
        inputs.forEach((input, i) => {
            const number = parseFloat(input.value);
            if (input.value.trim() !== '' && Number.isFinite(number)) data[box.keys[i]] = number;
        });
        if (box.keys.some(key => key in data)) data.unit = unit.value;
        obwpSetStyleGroup(block, box.group, Object.keys(data).length ? data : null, screen);
    };

    inputs.forEach(input => input.addEventListener('input', (e) => {
        e.stopPropagation();
        if (linked) inputs.forEach(other => { if (other !== input) other.value = input.value; });
        commit();
    }));
    unit.addEventListener('input', (e) => {
        e.stopPropagation();
        commit();
    });
    linkBtn.addEventListener('click', () => {
        linked = !linked;
        syncLink();
        if (linked) {
            const first = inputs.find(input => input.value.trim() !== '');
            inputs.forEach(input => { input.value = first ? first.value : ''; });
            commit();
        }
    });

    line.append(linkBtn, unit);
    row.append(title, line);
    return row;
}

// Un écart (config.json "gaps") : une valeur + unité, rangée dans values.style.base sous son nom
function obwpBuildGapControl(block, gap, screen = 'base') {
    const row = document.createElement('div');
    row.className = 'obwp-style-control obwp-gap-control';
    row.dataset.group = gap.name;
    const id = uniqueID('obwp-gap');
    const label = document.createElement('label');
    label.htmlFor = id;
    label.textContent = gap.label || gap.name;
    const line = document.createElement('div');
    line.className = 'obwp-box-inputs';

    const saved = obwpGetStyleGroup(block, gap.name, screen);
    const inherited = obwpInheritedStyle(block, gap.name, screen);
    const input = document.createElement('input');
    input.type = 'number';
    input.step = 'any';
    input.min = 0;
    input.id = id;
    input.value = (saved.value !== undefined && saved.value !== null) ? saved.value : '';
    if (inherited.value !== undefined) input.placeholder = inherited.value;
    const cell = document.createElement('div');
    cell.className = 'obwp-box-cell';
    cell.appendChild(input);

    const unit = document.createElement('select');
    unit.className = 'obwp-box-unit';
    unit.title = 'Unité';
    OBWP_UNITS_SPACING.forEach(u => unit.add(new Option(u, u)));
    if (OBWP_UNITS_SPACING.includes(saved.unit)) unit.value = saved.unit;
    else if (OBWP_UNITS_SPACING.includes(inherited.unit)) unit.value = inherited.unit;

    const commit = (e) => {
        e.stopPropagation(); // pas de name : on enregistre ici, pas dans l'écouteur du bloc
        const number = parseFloat(input.value);
        obwpSetStyleGroup(block, gap.name, (input.value.trim() !== '' && Number.isFinite(number))
            ? { value: number, unit: unit.value }
            : null, screen);
    };
    input.addEventListener('input', commit);
    unit.addEventListener('input', commit);

    line.append(cell, unit);
    row.append(label, line);
    return row;
}

// Largeur max du bloc (values.style.base.width) : valeur, unité, alignement. Vide = largeur du thème.
// content_width (conteneur) : largeur des blocs « contenus » qu'il contient, 1200 px par défaut.
const OBWP_UNITS_WIDTH = ['px', '%', 'rem', 'em', 'vw'];

function obwpBuildWidthControl(block, name, screen = 'base') {
    const row = document.createElement('div');
    row.className = 'obwp-style-control obwp-width-control';
    row.dataset.group = name;
    row.addEventListener('input', (e) => e.stopPropagation()); // pas de name, enregistré ici
    const id = uniqueID('obwp-width');
    const label = document.createElement('label');
    label.htmlFor = id;
    label.textContent = name === 'width' ? 'Largeur max' : 'Largeur du contenu';
    const line = document.createElement('div');
    line.className = 'obwp-box-inputs';

    const saved = obwpGetStyleGroup(block, name, screen);
    const inherited = obwpInheritedStyle(block, name, screen);
    const input = document.createElement('input');
    input.type = 'number';
    input.step = 'any';
    input.min = 0;
    input.id = id;
    input.placeholder = inherited.value !== undefined ? inherited.value : (name === 'content_width' ? '1200' : '');
    input.value = (saved.value !== undefined && saved.value !== null) ? saved.value : '';
    const cell = document.createElement('div');
    cell.className = 'obwp-box-cell';
    cell.appendChild(input);
    const unit = document.createElement('select');
    unit.className = 'obwp-box-unit';
    unit.title = 'Unité';
    OBWP_UNITS_WIDTH.forEach(u => unit.add(new Option(u, u)));
    if (OBWP_UNITS_WIDTH.includes(saved.unit)) unit.value = saved.unit;
    else if (OBWP_UNITS_WIDTH.includes(inherited.unit)) unit.value = inherited.unit;
    line.append(cell, unit);

    let align = ['left', 'center', 'right'].includes(saved.align) ? saved.align
        : (['left', 'center', 'right'].includes(inherited.align) ? inherited.align : 'center');
    let alignGroup = null;
    if (name === 'width') {
        alignGroup = document.createElement('div');
        alignGroup.className = 'obwp-segmented obwp-align-group';
        [['left', 'Gauche', 'editor-alignleft'], ['center', 'Centre', 'editor-aligncenter'], ['right', 'Droite', 'editor-alignright']]
            .forEach(([value, text, icon]) => {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.dataset.value = value;
                btn.title = text;
                btn.setAttribute('aria-label', text);
                btn.innerHTML = '<span class="dashicons dashicons-' + icon + '"></span>';
                btn.addEventListener('click', () => { align = value; commit(); });
                alignGroup.appendChild(btn);
            });
        line.appendChild(alignGroup);
    }

    function sync() {
        if (!alignGroup) return;
        alignGroup.querySelectorAll('button').forEach(btn => btn.classList.toggle('is-active', btn.dataset.value === align));
        alignGroup.hidden = input.value.trim() === '';
    }
    function commit() {
        const number = parseFloat(input.value);
        const data = (input.value.trim() !== '' && Number.isFinite(number) && number > 0)
            ? { value: number, unit: unit.value }
            : null;
        if (data && name === 'width') data.align = align;
        obwpSetStyleGroup(block, name, data, screen);
        sync();
    }
    input.addEventListener('input', commit);
    unit.addEventListener('input', commit);
    sync();

    row.append(label, line);
    if (name === 'content_width') {
        const hint = document.createElement('p');
        hint.className = 'obwp-style-hint';
        hint.textContent = 'Largeur des blocs contenus dans ce conteneur (quand il est en pleine largeur). Vide = 1200 px.';
        row.appendChild(hint);
    }
    return row;
}

// Bascule Normal / Survol en tête d'une section : deux panneaux, un seul visible. Le survol ne propose que
// ce qui ne bouge pas la mise en page (valeurs dans values.style.hover / values.bg.hover).
function obwpBuildStateSwitch(normalPane, hoverPane) {
    const wrap = document.createElement('div');
    wrap.className = 'obwp-state-switch';
    const group = document.createElement('div');
    group.className = 'obwp-segmented obwp-state-tabs';
    const buttons = [['normal', 'Normal'], ['hover', 'Survol']].map(([state, text]) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.dataset.state = state;
        btn.textContent = text;
        btn.addEventListener('click', () => show(state));
        group.appendChild(btn);
        return btn;
    });
    normalPane.classList.add('obwp-state-pane');
    hoverPane.classList.add('obwp-state-pane');
    function show(state) {
        normalPane.hidden = state !== 'normal';
        hoverPane.hidden = state !== 'hover';
        buttons.forEach(btn => btn.classList.toggle('is-active', btn.dataset.state === state));
    }
    show('normal');
    wrap.append(group, normalPane, hoverPane);
    return wrap;
}

// Couleur d'aperçu dans l'admin (une couleur du thème en var(--x) n'y existe pas : on prend son "preview")
function obwpColorPreview(value) {
    if (typeof value !== 'string') return 'transparent';
    if (value.startsWith('@')) {
        const color = php.theme_colors?.[value.slice(1)];
        if (!color) return 'transparent';
        return color.preview || (/^#[0-9a-f]{3,6}$/i.test(color.value) ? color.value : '#cccccc');
    }
    return value;
}

// Éditeur de dégradé : couleurs en nombre libre (position en % facultative) + angle.
// onChange reçoit { angle, stops: [{ color, pos? }] } à chaque modification.
function obwpBuildGradientEditor(initial, onChange) {
    const gradient = {
        angle: Number.isFinite(initial?.angle) ? initial.angle : 90,
        stops: Array.isArray(initial?.stops) && initial.stops.length >= 2
            ? initial.stops.map(stop => ({ ...stop }))
            : [{ color: '#000000' }, { color: '#ffffff' }],
    };
    const wrap = document.createElement('div');
    wrap.className = 'obwp-gradient-editor';
    const preview = document.createElement('div');
    preview.className = 'obwp-gradient-preview';
    const list = document.createElement('div');
    list.className = 'obwp-gradient-stops';
    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.className = 'button button-small';
    addBtn.textContent = '+ Ajouter une couleur';

    const angleLine = document.createElement('div');
    angleLine.className = 'obwp-bg-line';
    const angleLabel = document.createElement('span');
    angleLabel.className = 'obwp-box-title';
    angleLabel.textContent = 'Angle';
    const angle = document.createElement('input');
    angle.type = 'range';
    angle.min = 0;
    angle.max = 360;
    angle.step = 1;
    angle.value = gradient.angle;
    const angleValue = document.createElement('span');
    angleValue.className = 'obwp-range-value';
    angleLine.append(angleLabel, angle, angleValue);

    const emit = () => {
        const css = gradient.stops.map(stop => obwpColorPreview(stop.color) + (Number.isFinite(stop.pos) ? ' ' + stop.pos + '%' : '')).join(', ');
        preview.style.background = 'linear-gradient(90deg, ' + css + ')';
        angleValue.textContent = gradient.angle + '°';
        onChange({ angle: gradient.angle, stops: gradient.stops.map(stop => ({ ...stop })) });
    };

    function renderStops() {
        list.innerHTML = '';
        gradient.stops.forEach((stop, index) => {
            const row = document.createElement('div');
            row.className = 'obwp-gradient-stop';
            const picker = obwpColorPicker(stop.color);
            picker.addEventListener('input', () => { stop.color = picker.value; emit(); });
            const pos = document.createElement('input');
            pos.type = 'number';
            pos.min = 0;
            pos.max = 100;
            pos.step = 1;
            pos.placeholder = 'auto';
            pos.title = 'Position en % (vide = répartie automatiquement)';
            pos.value = Number.isFinite(stop.pos) ? stop.pos : '';
            pos.addEventListener('input', () => {
                const number = parseInt(pos.value, 10);
                if (pos.value.trim() !== '' && Number.isFinite(number)) stop.pos = Math.max(0, Math.min(100, number));
                else delete stop.pos;
                emit();
            });
            const percent = document.createElement('span');
            percent.className = 'obwp-range-value';
            percent.textContent = '%';
            const remove = document.createElement('button');
            remove.type = 'button';
            remove.className = 'obwp-box-link obwp-gradient-remove';
            remove.title = 'Retirer cette couleur';
            remove.innerHTML = '<span class="dashicons dashicons-no-alt"></span>';
            remove.disabled = gradient.stops.length <= 2;
            remove.addEventListener('click', () => {
                if (gradient.stops.length <= 2) return;
                gradient.stops.splice(index, 1);
                renderStops();
                emit();
            });
            row.append(picker, pos, percent, remove);
            list.appendChild(row);
        });
        addBtn.hidden = gradient.stops.length >= 20; // même limite que le serveur
    }

    addBtn.addEventListener('click', () => {
        const last = gradient.stops[gradient.stops.length - 1];
        gradient.stops.push({ color: last ? last.color : '#ffffff' });
        renderStops();
        emit();
    });
    angle.addEventListener('input', () => { gradient.angle = parseInt(angle.value, 10) || 0; emit(); });

    renderStops();
    const css = gradient.stops.map(stop => obwpColorPreview(stop.color) + (Number.isFinite(stop.pos) ? ' ' + stop.pos + '%' : '')).join(', ');
    preview.style.background = 'linear-gradient(90deg, ' + css + ')';
    angleValue.textContent = gradient.angle + '°';
    wrap.append(preview, list, addBtn, angleLine);
    return wrap;
}

// Couleur de la bordure : couleur du texte / unie / dégradé (normal), ou inchangée / unie / dégradé (survol).
// Normal : dans values.style.base.border (avec les épaisseurs) ; survol : values.style.hover.border.
function obwpBuildBorderColorControl(block, state) {
    const isHover = state === 'hover';
    const row = document.createElement('div');
    row.className = 'obwp-style-control obwp-border-color';
    row.addEventListener('input', (e) => e.stopPropagation()); // pas de name, enregistré ici
    const title = document.createElement('span');
    title.className = 'obwp-box-title';
    title.textContent = isHover ? 'Couleur de la bordure au survol' : 'Couleur de la bordure';

    const saved = obwpGetStyleGroup(block, 'border', isHover ? 'hover' : 'base');
    let color = saved.color || '#000000';
    let gradient = saved.gradient || null;
    const mode = document.createElement('select');
    (isHover
        ? [['', 'Inchangée'], ['solid', 'Couleur unie'], ['gradient', 'Dégradé']]
        : [['', 'Couleur du texte'], ['solid', 'Couleur unie'], ['gradient', 'Dégradé']]
    ).forEach(([value, text]) => mode.add(new Option(text, value)));
    mode.value = saved.gradient ? 'gradient' : (saved.color ? 'solid' : '');

    const picker = obwpColorPicker(color);
    const pickerLine = document.createElement('div');
    pickerLine.className = 'obwp-bg-line';
    pickerLine.appendChild(picker);
    const editor = obwpBuildGradientEditor(gradient || { stops: [{ color: color }, { color: '#ffffff' }] }, (value) => {
        gradient = value;
        save();
    });

    function save() {
        const value = mode.value === 'solid' ? { color } : (mode.value === 'gradient' && gradient ? { gradient } : {});
        if (isHover) {
            obwpSetStyleGroup(block, 'border', Object.keys(value).length ? value : null, 'hover');
        } else {
            const data = Object.assign({}, obwpGetStyleGroup(block, 'border'));
            delete data.color;
            delete data.gradient;
            Object.assign(data, value);
            obwpSetStyleGroup(block, 'border', Object.keys(data).length ? data : null);
        }
        sync();
    }
    function sync() {
        pickerLine.hidden = mode.value !== 'solid';
        editor.hidden = mode.value !== 'gradient';
    }
    mode.addEventListener('input', () => {
        // Le dégradé part de l'éditeur tel qu'il est affiché (2 couleurs par défaut)
        if (mode.value === 'gradient' && !gradient) editor.querySelector('input[type="range"]').dispatchEvent(new Event('input'));
        save();
    });
    picker.addEventListener('input', () => { color = picker.value; save(); });
    sync();

    row.append(title, mode, pickerLine, editor);
    return row;
}

// Choix en boutons groupés ('' = valeur du thème). options : [valeur, texte, dashicon facultatif]
function obwpBuildChoice(labelText, options, current, onPick) {
    const row = document.createElement('div');
    row.className = 'obwp-style-control obwp-choice';
    const title = document.createElement('span');
    title.className = 'obwp-box-title';
    title.textContent = labelText;
    const group = document.createElement('div');
    group.className = 'obwp-segmented';
    const buttons = options.map(([value, text, icon]) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.dataset.value = value;
        if (icon) {
            btn.innerHTML = '<span class="dashicons dashicons-' + icon + '"></span>';
            btn.title = text;
            btn.setAttribute('aria-label', text);
        } else {
            btn.textContent = text;
        }
        btn.addEventListener('click', () => { sync(value); onPick(value); });
        group.appendChild(btn);
        return btn;
    });
    function sync(value) {
        buttons.forEach(btn => btn.classList.toggle('is-active', btn.dataset.value === (value || '')));
    }
    sync(current);
    row.append(title, group);
    return row;
}

// Section Alignement : blocs dans le conteneur (values.align { h, v }) et texte du bloc (style.base.text_align)
// screen = 'base' (Ordi) ou un palier : values.align.bp.<slug> et values.style.bp.<slug>.text_align
function obwpBuildAlignControls(block, section, screen = 'base') {
    const wrap = document.createElement('div');
    wrap.className = 'obwp-align-controls';
    const isObject = obwpIsObject;
    const isBreakpoint = screen !== 'base';
    const empty = isBreakpoint ? 'Hérité' : 'Par défaut'; // palier : '' = valeur de l'écran au-dessus

    if (section.alignContainer) {
        const saved = obwpAlignState(block, screen);
        const setAlign = (axis, value) => {
            if (!block.values || Array.isArray(block.values)) block.values = {};
            const align = isObject(block.values.align) ? { ...block.values.align } : {};
            if (isBreakpoint) {
                const bps = isObject(align.bp) ? { ...align.bp } : {};
                const state = isObject(bps[screen]) ? { ...bps[screen] } : {};
                if (value) state[axis] = value;
                else delete state[axis];
                if (Object.keys(state).length) bps[screen] = state;
                else delete bps[screen];
                if (Object.keys(bps).length) align.bp = bps;
                else delete align.bp;
            } else if (value) {
                align[axis] = value;
            } else {
                delete align[axis];
            }
            if (Object.keys(align).length) block.values.align = align;
            else delete block.values.align;
            const JSON = exportPageJSON();
            refreshSideJSON(JSON);
            obwpUpdateStyleTabDot(block);
            obwpRefreshScreenMarks(block);
        };
        const choice = (key, labelText, options) => {
            const row = obwpBuildChoice(labelText, options, saved[key], value => setAlign(key, value));
            row.dataset.alignKey = key;
            wrap.appendChild(row);
        };
        // Palier : sens des blocs (en colonne / en ligne), par défaut celui de l'écran au-dessus
        if (isBreakpoint) choice('dir', 'Sens des blocs', [['', empty], ['column', 'En colonne'], ['row', 'En ligne']]);
        choice('h', 'Blocs : horizontal', [['', empty], ['start', 'Gauche'], ['center', 'Centre'], ['end', 'Droite']]);
        choice('v', 'Blocs : vertical', [['', empty], ['start', 'Haut'], ['center', 'Centre'], ['end', 'Bas']]);
        const hint = document.createElement('p');
        hint.className = 'obwp-style-hint';
        hint.textContent = 'Place les blocs dans le conteneur. Côte à côte, un alignement horizontal rend à chaque bloc sa largeur naturelle au lieu d\'une part égale.';
        wrap.appendChild(hint);
    }
    if (section.alignText) {
        const saved = obwpStyleState(block, screen).text_align || '';
        const row = obwpBuildChoice('Texte',
            [['', empty], ['left', 'Gauche', 'editor-alignleft'], ['center', 'Centre', 'editor-aligncenter'],
             ['right', 'Droite', 'editor-alignright'], ['justify', 'Justifié', 'editor-justify']],
            saved, value => obwpSetStyleGroup(block, 'text_align', value || null, screen));
        row.dataset.group = 'text_align';
        wrap.appendChild(row);
    }
    return wrap;
}

// Trait de la bordure (normal seulement) + sa couleur
function obwpBuildBorderLineControl(block) {
    const wrap = document.createElement('div');
    wrap.className = 'obwp-border-line';
    const row = document.createElement('div');
    row.className = 'obwp-style-control';
    row.addEventListener('input', (e) => e.stopPropagation());
    const label = document.createElement('label');
    label.textContent = 'Trait';
    const style = document.createElement('select');
    style.id = uniqueID('obwp-border-style');
    label.htmlFor = style.id;
    [['solid', 'Plein'], ['dashed', 'Tirets'], ['dotted', 'Pointillés'], ['double', 'Double']]
        .forEach(([value, text]) => style.add(new Option(text, value)));
    const saved = obwpGetStyleGroup(block, 'border');
    if (saved.style) style.value = saved.style;
    style.addEventListener('input', () => {
        obwpSetStyleGroup(block, 'border', Object.assign({}, obwpGetStyleGroup(block, 'border'), { style: style.value }));
    });
    row.append(label, style);
    wrap.append(row, obwpBuildBorderColorControl(block, 'base'));
    return wrap;
}

// Ombre (values.style.base.shadow, ou values.style.hover.shadow au survol), en px
function obwpBuildShadowControl(block, state = 'base') {
    const isHover = state === 'hover';
    const wrap = document.createElement('div');
    wrap.className = 'obwp-shadow-control';
    wrap.addEventListener('input', (e) => e.stopPropagation()); // pas de name, enregistré ici
    // Au survol, les valeurs de départ reprennent l'ombre normale : on ne règle que ce qui change
    const start = Object.assign({ type: '', x: 0, y: 4, blur: 12, spread: 0, color: '#000000', opacity: 25 },
        isHover ? obwpGetStyleGroup(block, 'shadow') : {});
    const data = Object.assign(start, isHover ? { type: '' } : {}, obwpGetStyleGroup(block, 'shadow', state));

    const typeRow = document.createElement('div');
    typeRow.className = 'obwp-style-control';
    const typeTitle = document.createElement('span');
    typeTitle.className = 'obwp-box-title';
    typeTitle.textContent = isHover ? 'Ombre au survol' : 'Ombre';
    const typeGroup = document.createElement('div');
    typeGroup.className = 'obwp-segmented';
    const types = isHover
        ? [['', 'Inchangée'], ['none', 'Aucune'], ['outset', 'Extérieure'], ['inset', 'Intérieure']]
        : [['', 'Aucune'], ['outset', 'Extérieure'], ['inset', 'Intérieure']];
    const typeButtons = types.map(([value, text]) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = text;
        btn.addEventListener('click', () => { data.type = value; save(); });
        typeGroup.appendChild(btn);
        return [value, btn];
    });
    typeRow.append(typeTitle, typeGroup);

    const options = document.createElement('div');
    options.className = 'obwp-shadow-options';
    const numbers = document.createElement('div');
    numbers.className = 'obwp-box-inputs';
    [['x', 'Horizontal'], ['y', 'Vertical'], ['blur', 'Flou'], ['spread', 'Étendue']].forEach(([key, caption]) => {
        const cell = document.createElement('label');
        cell.className = 'obwp-box-cell';
        const input = document.createElement('input');
        input.type = 'number';
        input.step = 1;
        if (key === 'blur') input.min = 0;
        input.value = data[key];
        input.addEventListener('input', () => { data[key] = parseInt(input.value, 10) || 0; save(); });
        const text = document.createElement('span');
        text.textContent = caption;
        cell.append(input, text);
        numbers.appendChild(cell);
    });
    const px = document.createElement('span');
    px.className = 'obwp-range-value';
    px.textContent = 'px';
    numbers.appendChild(px);

    const colorLine = document.createElement('div');
    colorLine.className = 'obwp-bg-line';
    const color = obwpColorPicker(data.color);
    color.addEventListener('input', () => { data.color = color.value; save(); });
    const opacity = document.createElement('input');
    opacity.type = 'range';
    opacity.min = 0;
    opacity.max = 100;
    opacity.step = 1;
    opacity.value = data.opacity;
    opacity.title = 'Opacité';
    const opacityValue = document.createElement('span');
    opacityValue.className = 'obwp-range-value';
    opacity.addEventListener('input', () => { data.opacity = parseInt(opacity.value, 10) || 0; save(); });
    colorLine.append(color, opacity, opacityValue);
    options.append(numbers, colorLine);

    function sync() {
        typeButtons.forEach(([value, btn]) => btn.classList.toggle('is-active', value === (data.type || '')));
        options.hidden = !data.type || data.type === 'none';
        opacityValue.textContent = data.opacity + ' %';
    }
    function save() {
        let value = null;
        if (data.type === 'none') value = { type: 'none' };
        else if (data.type) value = { ...data };
        obwpSetStyleGroup(block, 'shadow', value, state);
        sync();
    }
    sync();
    wrap.append(typeRow, options);
    return wrap;
}

// Section Survol : durée des transitions et mouvement (values.style.hover : duration, lift, scale)
function obwpBuildHoverMotionControl(block) {
    const wrap = document.createElement('div');
    wrap.className = 'obwp-hover-motion';
    wrap.addEventListener('input', (e) => e.stopPropagation()); // pas de name, enregistré ici
    const hover = () => {
        const value = block.values?.style?.hover;
        return (value && typeof value === 'object' && !Array.isArray(value)) ? value : {};
    };
    const rows = [
        { key: 'lift', label: 'Soulever', min: -20, max: 40, step: 1, def: 0, suffix: ' px' },
        { key: 'scale', label: 'Zoom', min: 90, max: 120, step: 1, def: 100, suffix: ' %' },
        { key: 'duration', label: 'Durée de la transition', min: 0, max: 1500, step: 50, def: 300, suffix: ' ms' },
    ];
    rows.forEach(def => {
        const row = document.createElement('div');
        row.className = 'obwp-style-control';
        const label = document.createElement('label');
        label.textContent = def.label;
        const line = document.createElement('div');
        line.className = 'obwp-bg-line';
        const input = document.createElement('input');
        input.type = 'range';
        input.id = uniqueID('obwp-hover');
        label.htmlFor = input.id;
        input.min = def.min;
        input.max = def.max;
        input.step = def.step;
        const saved = hover()[def.key];
        input.value = Number.isFinite(saved) ? saved : def.def;
        const output = document.createElement('span');
        output.className = 'obwp-range-value';
        const reset = document.createElement('button');
        reset.type = 'button';
        reset.className = 'button button-small';
        reset.textContent = 'Par défaut';
        const sync = () => {
            output.textContent = input.value + def.suffix;
            reset.hidden = !Number.isFinite(hover()[def.key]);
        };
        input.addEventListener('input', () => {
            const number = parseInt(input.value, 10);
            obwpSetStyleGroup(block, def.key, number === def.def && def.key !== 'duration' ? null : number, 'hover');
            sync();
        });
        reset.addEventListener('click', () => {
            input.value = def.def;
            obwpSetStyleGroup(block, def.key, null, 'hover');
            sync();
        });
        sync();
        line.append(input, output, reset);
        row.append(label, line);
        wrap.appendChild(row);
    });
    const hint = document.createElement('p');
    hint.className = 'obwp-style-hint';
    hint.textContent = 'Les couleurs, ombres et fond au survol se règlent dans leurs sections (bascule Normal / Survol).';
    wrap.appendChild(hint);
    return wrap;
}

// ---- Fond du conteneur (values.bg) : couleur, image (ID d'attachement), overlay, flou, motif ----
// Nettoyé à la sauvegarde et rendu côté PHP (obwp_sanitize_block_bg(), obwp_bg_html(), obwp_bg_css()).
function obwpBuildBackgroundControl(block) {
    const isObject = v => v && typeof v === 'object' && !Array.isArray(v);
    const bg = isObject(block.values?.bg) ? structuredClone(block.values.bg) : {};
    const wrap = document.createElement('div');
    wrap.className = 'obwp-bg-control';

    // Pas de name sur ces champs : on enregistre ici, l'écouteur du bloc ne doit pas les voir
    wrap.addEventListener('input', (e) => e.stopPropagation());

    const save = () => {
        if (!bg.image) { delete bg.size; delete bg.position; delete bg.blur; }
        if (!bg.blur) delete bg.blur;
        if (!bg.overlay_opacity) { delete bg.overlay; delete bg.overlay_opacity; }
        if (!bg.color) delete bg.color;
        if (!bg.pattern || !bg.pattern.type) delete bg.pattern;
        if (!block.values || Array.isArray(block.values)) block.values = {};
        if (Object.keys(bg).length) block.values.bg = structuredClone(bg);
        else delete block.values.bg;
        const JSON = exportPageJSON();
        refreshSideJSON(JSON);
        obwpUpdateStyleTabDot(block);
        syncVisibility();
    };

    const field = (labelText, control, extra) => {
        const row = document.createElement('div');
        row.className = 'obwp-style-control';
        const label = document.createElement('label');
        label.textContent = labelText;
        if (control.id) label.htmlFor = control.id;
        const line = document.createElement('div');
        line.className = 'obwp-bg-line';
        line.append(control, ...(extra || []));
        row.append(label, line);
        return row;
    };
    const range = (min, max, value, suffix) => {
        const input = document.createElement('input');
        input.type = 'range';
        input.min = min;
        input.max = max;
        input.step = 1;
        input.value = value;
        input.id = uniqueID('obwp-range');
        const output = document.createElement('span');
        output.className = 'obwp-range-value';
        const sync = () => { output.textContent = input.value + suffix; };
        sync();
        input.addEventListener('input', sync);
        input.addEventListener('obwp-sync', sync); // valeur changée par le code
        return { input, output };
    };
    const color = (value) => obwpColorPicker(value); // couleurs du thème + couleur libre
    const select = (options, value) => {
        const el = document.createElement('select');
        el.id = uniqueID('obwp-select');
        options.forEach(([val, text]) => el.add(new Option(text, val)));
        if (options.some(([val]) => val === value)) el.value = value;
        return el;
    };
    const smallButton = (text) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'button button-small';
        btn.textContent = text;
        return btn;
    };
    const group = (title) => {
        const el = document.createElement('div');
        el.className = 'obwp-bg-group';
        const heading = document.createElement('span');
        heading.className = 'obwp-box-title';
        heading.textContent = title;
        el.appendChild(heading);
        wrap.appendChild(el);
        return el;
    };

    // Couleur de fond
    const colorGroup = group('Couleur');
    const bgColor = color(bg.color || '#ffffff');
    const bgColorClear = smallButton('Aucune');
    bgColor.addEventListener('input', () => { bg.color = bgColor.value; save(); });
    bgColorClear.addEventListener('click', () => { delete bg.color; save(); });
    colorGroup.appendChild(field('Couleur de fond', bgColor, [bgColorClear]));

    // Image
    const imageGroup = group('Image');
    const preview = document.createElement('div');
    preview.className = 'obwp-bg-preview';
    const chooseBtn = smallButton('Choisir une image');
    const removeBtn = smallButton('Retirer');
    const imageLine = document.createElement('div');
    imageLine.className = 'obwp-bg-line';
    imageLine.append(preview, chooseBtn, removeBtn);
    imageGroup.appendChild(imageLine);

    const showPreview = (url) => {
        preview.innerHTML = '';
        if (!url) return;
        const img = document.createElement('img');
        img.src = url;
        img.alt = '';
        preview.appendChild(img);
    };
    if (bg.image && window.wp?.media?.attachment) {
        const attachment = wp.media.attachment(bg.image);
        attachment.fetch().then(() => {
            const data = attachment.toJSON();
            showPreview(data.sizes?.thumbnail?.url || data.url);
        });
    }
    chooseBtn.addEventListener('click', () => {
        if (!window.wp?.media) return;
        const frame = wp.media({
            title: 'Image de fond',
            button: { text: 'Utiliser cette image' },
            library: { type: 'image' },
            multiple: false,
        });
        frame.on('open', () => {
            if (!bg.image) return;
            const attachment = wp.media.attachment(bg.image);
            attachment.fetch();
            frame.state().get('selection').add(attachment);
        });
        frame.on('select', () => {
            const data = frame.state().get('selection').first().toJSON();
            bg.image = data.id;
            showPreview(data.sizes?.thumbnail?.url || data.url);
            save();
        });
        frame.open();
    });
    removeBtn.addEventListener('click', () => { delete bg.image; showPreview(''); save(); });

    const imageOptions = document.createElement('div');
    imageOptions.className = 'obwp-bg-image-options';
    const size = select([['cover', 'Couvrir'], ['contain', 'Contenir'], ['auto', 'Taille réelle']], bg.size || 'cover');
    size.addEventListener('input', () => { bg.size = size.value; save(); });
    const position = select([['center', 'Centre'], ['top', 'Haut'], ['bottom', 'Bas'], ['left', 'Gauche'], ['right', 'Droite']], bg.position || 'center');
    position.addEventListener('input', () => { bg.position = position.value; save(); });
    const blur = range(0, 40, bg.blur || 0, ' px');
    blur.input.addEventListener('input', () => { bg.blur = parseInt(blur.input.value, 10) || 0; save(); });
    imageOptions.append(
        field('Taille', size),
        field('Position', position),
        field('Flou', blur.input, [blur.output]),
    );
    imageGroup.appendChild(imageOptions);

    // Overlay
    const overlayGroup = group('Overlay');
    const overlayColor = color(bg.overlay || '#000000');
    const overlayOpacity = range(0, 100, bg.overlay_opacity || 0, ' %');
    overlayColor.addEventListener('input', () => { bg.overlay = overlayColor.value; save(); });
    overlayOpacity.input.addEventListener('input', () => {
        bg.overlay_opacity = parseInt(overlayOpacity.input.value, 10) || 0;
        bg.overlay = overlayColor.value;
        save();
    });
    overlayGroup.append(field('Couleur', overlayColor), field('Opacité', overlayOpacity.input, [overlayOpacity.output]));

    // Motif (liste venant de PHP : obwp_get_bg_patterns(), filtrable)
    const patternGroup = group('Motif');
    const patterns = (php.bg_patterns && typeof php.bg_patterns === 'object') ? php.bg_patterns : {};
    const pattern = isObject(bg.pattern) ? bg.pattern : {};
    const patternType = select([['', 'Aucun'], ...Object.entries(patterns)], pattern.type || '');
    const patternColor = color(pattern.color || '#000000');
    const patternOpacity = range(0, 100, pattern.opacity ?? 20, ' %');
    const patternSize = range(2, 200, pattern.size ?? 16, ' px');
    const savePattern = () => {
        bg.pattern = patternType.value ? {
            type: patternType.value,
            color: patternColor.value,
            opacity: parseInt(patternOpacity.input.value, 10) || 0,
            size: parseInt(patternSize.input.value, 10) || 16,
        } : null;
        save();
    };
    [patternType, patternColor, patternOpacity.input, patternSize.input].forEach(el => el.addEventListener('input', savePattern));
    const patternOptions = document.createElement('div');
    patternOptions.className = 'obwp-bg-pattern-options';
    patternOptions.append(
        field('Couleur', patternColor),
        field('Opacité', patternOpacity.input, [patternOpacity.output]),
        field('Taille', patternSize.input, [patternSize.output]),
    );
    patternGroup.append(field('Type', patternType), patternOptions);

    // Options affichées seulement quand elles servent
    function syncVisibility() {
        bgColorClear.hidden = !bg.color;
        bgColor.classList.toggle('obwp-color-unset', !bg.color);
        removeBtn.hidden = !bg.image;
        chooseBtn.textContent = bg.image ? 'Changer d\'image' : 'Choisir une image';
        imageOptions.hidden = !bg.image;
        patternOptions.hidden = !patternType.value;
        if (typeof syncHover === 'function') syncHover();
    }

    // ---- Survol (values.bg.hover) : seules les valeurs réglées changent, les autres restent comme en normal ----
    const hoverPane = document.createElement('div');
    hoverPane.className = 'obwp-bg-control';
    hoverPane.addEventListener('input', (e) => e.stopPropagation());
    const hover = () => (bg.hover = isObject(bg.hover) ? bg.hover : {});
    const saveHover = () => {
        if (bg.hover && !Object.keys(bg.hover).length) delete bg.hover;
        save();
    };
    const hoverGroup = (title) => {
        const el = group(title);
        hoverPane.appendChild(el); // group() l'a mis dans le panneau normal : on le déplace
        return el;
    };
    const resetButton = (onClick) => {
        const btn = smallButton('Comme normal');
        btn.title = 'Garder la valeur normale au survol';
        btn.addEventListener('click', onClick);
        return btn;
    };

    // Couleur
    const hColorGroup = hoverGroup('Couleur');
    const hColor = color(bg.hover?.color || bg.color || '#ffffff');
    const hColorReset = resetButton(() => { delete hover().color; saveHover(); });
    hColor.addEventListener('input', () => { hover().color = hColor.value; saveHover(); });
    hColorGroup.appendChild(field('Couleur de fond', hColor, [hColorReset]));

    // Overlay
    const hOverlayGroup = hoverGroup('Overlay');
    const hOverlayColor = color(bg.hover?.overlay || bg.overlay || '#000000');
    const hOverlayOpacity = range(0, 100, bg.hover?.overlay_opacity ?? bg.overlay_opacity ?? 0, ' %');
    const hOverlayReset = resetButton(() => { delete hover().overlay; delete hover().overlay_opacity; saveHover(); });
    const saveOverlay = () => {
        hover().overlay = hOverlayColor.value;
        hover().overlay_opacity = parseInt(hOverlayOpacity.input.value, 10) || 0;
        saveHover();
    };
    hOverlayColor.addEventListener('input', saveOverlay);
    hOverlayOpacity.input.addEventListener('input', saveOverlay);
    hOverlayGroup.append(field('Couleur', hOverlayColor), field('Opacité', hOverlayOpacity.input, [hOverlayOpacity.output, hOverlayReset]));

    // Image : zoom et flou
    const hImageGroup = hoverGroup('Image');
    const hZoom = range(100, 150, bg.hover?.zoom ?? 100, ' %');
    hZoom.input.addEventListener('input', () => {
        const value = parseInt(hZoom.input.value, 10) || 100;
        if (value === 100) delete hover().zoom;
        else hover().zoom = value;
        saveHover();
    });
    const hBlur = range(0, 40, bg.hover?.blur ?? bg.blur ?? 0, ' px');
    const hBlurReset = resetButton(() => { delete hover().blur; saveHover(); });
    hBlur.input.addEventListener('input', () => { hover().blur = parseInt(hBlur.input.value, 10) || 0; saveHover(); });
    hImageGroup.append(field('Zoom', hZoom.input, [hZoom.output]), field('Flou', hBlur.input, [hBlur.output, hBlurReset]));

    // « Inchangé » grisé : la valeur affichée est la valeur normale
    function syncHover() {
        const h = isObject(bg.hover) ? bg.hover : {};
        hColorReset.hidden = !h.color;
        hColor.classList.toggle('obwp-color-unset', !h.color);
        hOverlayReset.hidden = h.overlay_opacity === undefined;
        hOverlayGroup.classList.toggle('obwp-hover-unset', h.overlay_opacity === undefined);
        hBlurReset.hidden = h.blur === undefined;
        hImageGroup.hidden = !bg.image;
        if (h.color === undefined) hColor.value = bg.color || '#ffffff';
        if (h.overlay_opacity === undefined) {
            hOverlayOpacity.input.value = bg.overlay_opacity || 0;
            hOverlayOpacity.input.dispatchEvent(new Event('obwp-sync'));
        }
        if (h.blur === undefined) {
            hBlur.input.value = bg.blur || 0;
            hBlur.input.dispatchEvent(new Event('obwp-sync'));
        }
    }
    syncVisibility();
    const outer = obwpBuildStateSwitch(wrap, hoverPane);
    outer.addEventListener('input', (e) => e.stopPropagation());
    return outer;
}

// CodeMirror de WordPress (wp.codeEditor) sur la zone de texte du CSS perso. Sans réglages
// (coloration syntaxique désactivée dans le profil), la zone de texte reste telle quelle.
function obwpInitCssEditor(block, textarea) {
    if (textarea.dataset.codeEditor || !window.obwpCodeEditorSettings || !window.wp?.codeEditor) return;
    textarea.dataset.codeEditor = '1';
    const settings = JSON.parse(JSON.stringify(window.obwpCodeEditorSettings));
    settings.codemirror = Object.assign({}, settings.codemirror, {
        indentUnit: 4,
        tabSize: 4,
        indentWithTabs: false,
        lineWrapping: true,
        viewportMargin: Infinity, // hauteur qui suit le contenu (bornée en CSS)
    });
    const editor = wp.codeEditor.initialize(textarea, settings);
    const cm = editor.codemirror;
    // La zone de texte reste la source : l'écouteur du bloc lit son name (custom_css) à chaque modification
    cm.on('change', () => {
        textarea.value = cm.getValue();
        textarea.dispatchEvent(new Event('input', { bubbles: true }));
    });
    block.cssEditors = block.cssEditors || [];
    block.cssEditors.push(cm);
    cm.refresh();
}

function obwpSyncSegmented(group, checked) {
    group.querySelectorAll('button').forEach(btn => {
        const active = (btn.dataset.value === '1') === !!checked;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
}

// Construit l'onglet Style (au premier clic) et y met les valeurs enregistrées
function obwpBuildStylePane(block) {
    const pane = document.createElement('div');
    pane.className = 'obwp-pane obwp-pane-style';
    const parts = []; // par section : ses réglages par écran, reconstruits au changement d'écran

    block.styleSections.forEach((section, index) => {
        const details = document.createElement('details');
        details.className = 'obwp-style-section';
        details.dataset.section = section.key;
        if (index === 0) {
            details.open = true;
            details.dataset.initialOpen = '1'; // son événement toggle (asynchrone) ne doit refermer aucune section
        }
        const summary = document.createElement('summary');
        summary.textContent = section.label;
        const body = document.createElement('div');
        body.className = 'obwp-style-section-body';
        details.append(summary, body);

        section.fields.forEach(name => {
            const { row, field } = obwpBuildStyleControl(block, name);
            if (!field) return;
            body.appendChild(row);

            const value = readFieldValue(block.values?.[name], isFieldStatic(block, name, field));
            if (field.type === 'checkbox') {
                field.checked = value === true;
            } else if (value !== '' && value !== null && value !== undefined) {
                field.value = value;
            }
            const group = row.querySelector('.obwp-segmented');
            if (group) obwpSyncSegmented(group, field.checked);

            // Champ connu du bloc, comme ceux du admin.php (relu au changement de langue par setValues())
            const target = (block.option_fields && !Array.isArray(block.option_fields) && name in block.option_fields)
                ? block.option_fields : block.fields;
            if (target && !Array.isArray(target)) target[name] = field;
        });

        // Réglages par écran (largeur, alignement, espacements, gaps) : construits pour l'écran choisi
        // (Ordi ou un palier), et reconstruits quand on en change. Les autres réglages sont communs à tous les écrans.
        const responsiveBoxes = section.key === 'spacing';
        const responsive = !!((section.widths && section.widths.length) || section.alignContainer || section.alignText
            || responsiveBoxes || (section.gaps && section.gaps.length));
        const respHost = document.createElement('div');
        respHost.className = 'obwp-resp-host';
        const renderResponsive = () => {
            const screen = obwpScreen;
            respHost.replaceChildren();
            (section.widths || []).forEach(name => respHost.appendChild(obwpBuildWidthControl(block, name, screen)));
            if (section.alignContainer || section.alignText) respHost.appendChild(obwpBuildAlignControls(block, section, screen));
            if (responsiveBoxes) section.boxes.forEach(box => respHost.appendChild(obwpBuildBoxControl(block, box, screen)));
            (section.gaps || []).forEach(gap => respHost.appendChild(obwpBuildGapControl(block, gap, screen)));
            if (responsiveBoxes || (section.gaps && section.gaps.length) || (section.widths && section.widths.length)) {
                const hint = document.createElement('p');
                hint.className = 'obwp-style-hint';
                hint.textContent = screen === 'base' ? 'Case vide = valeur du thème.' : 'Case vide = valeur de l\'écran au-dessus (en gris).';
                respHost.appendChild(hint);
            }
        };
        if (responsive) {
            details.classList.add('obwp-has-responsive');
            body.appendChild(respHost);
            parts.push({ details, render: renderResponsive });
        }

        // Section avec bascule Normal / Survol : les réglages normaux vont dans le premier panneau
        let target = body;
        let hoverPane = null;
        if (section.hoverable) {
            target = document.createElement('div');
            hoverPane = document.createElement('div');
            body.appendChild(obwpBuildStateSwitch(target, hoverPane));
        }
        if (!responsiveBoxes) (section.boxes || []).forEach(box => target.appendChild(obwpBuildBoxControl(block, box)));
        if (section.borderLine) target.appendChild(obwpBuildBorderLineControl(block));
        if (section.shadow) target.appendChild(obwpBuildShadowControl(block));
        if (hoverPane) {
            if (section.borderLine) hoverPane.appendChild(obwpBuildBorderColorControl(block, 'hover'));
            if (section.shadow) hoverPane.appendChild(obwpBuildShadowControl(block, 'hover'));
        }
        if (section.hoverMotion) body.appendChild(obwpBuildHoverMotionControl(block));
        // CSS perso : CodeMirror créé à l'ouverture de la section (et une fois l'onglet visible)
        const cssField = body.querySelector('textarea[name="custom_css"]');
        if (cssField) {
            const initCss = () => {
                if (details.open && block.stylePane && !block.stylePane.hidden) obwpInitCssEditor(block, cssField);
            };
            details.addEventListener('toggle', initCss);
            block.initCssEditor = initCss;
        }
        if (section.background) body.appendChild(obwpBuildBackgroundControl(block));
        if (section.boxes && !responsiveBoxes) {
            const hint = document.createElement('p');
            hint.className = 'obwp-style-hint';
            hint.textContent = 'Case vide = valeur du thème.';
            target.appendChild(hint); // sous les réglages normaux (bascule Normal / Survol)
        }

        // Une seule section ouverte à la fois
        details.addEventListener('toggle', () => {
            if (details.dataset.initialOpen) {
                delete details.dataset.initialOpen;
                return;
            }
            if (!details.open) return;
            pane.querySelectorAll(':scope > details.obwp-style-section[open]').forEach(other => {
                if (other !== details) other.open = false;
            });
        });
        pane.appendChild(details);
    });

    // Sélecteur d'écran (Options du thème > Breakpoints), si le bloc a des réglages par écran pour cet utilisateur
    const lib = blocksLibrary[block.type] || {};
    const canHide = canAdvancedOptions && !(lib.options && lib.options['no-wrapper']);
    if (OBWP_BREAKPOINTS.length && (parts.length || canHide)) {
        block.screenUI = obwpBuildScreenBar(block, pane, canHide);
        pane.prepend(block.screenUI.bar);
    }
    // Sur un palier, seules les sections qui ont des réglages par écran restent (classe obwp-screen-bp, admin.css)
    pane.obwpApplyScreen = () => {
        const screen = block.screenUI ? obwpScreen : 'base';
        pane.classList.toggle('obwp-screen-bp', screen !== 'base');
        parts.forEach(part => part.render());
        if (screen !== 'base' && !pane.querySelector(':scope > details.obwp-has-responsive[open]')) {
            const first = pane.querySelector(':scope > details.obwp-has-responsive');
            if (first) first.open = true;
        }
        obwpRefreshScreenMarks(block);
    };
    pane.obwpApplyScreen();
    obwpStylePanes.add(pane);

    // Pastille de l'onglet : après l'enregistrement de la valeur par l'écouteur du bloc
    pane.addEventListener('input', () => setTimeout(() => obwpUpdateStyleTabDot(block), 0));
    return pane;
}

function obwpShowBlockTab(block, tab) {
    if (tab === 'style' && !block.stylePane) {
        block.stylePane = obwpBuildStylePane(block);
        block.stylePane.hidden = true;
        block.contentPane.after(block.stylePane);
    }
    block.contentPane.hidden = tab !== 'content';
    if (block.stylePane) block.stylePane.hidden = tab !== 'style';
    if (tab === 'style') {
        if (block.initCssEditor) block.initCssEditor();
        // CodeMirror mesure mal quand il était caché : on le recalcule à l'affichage
        (block.cssEditors || []).forEach(cm => cm.refresh());
    }
    block.tabsBar.querySelectorAll('.obwp-tab').forEach(btn => {
        const active = btn.dataset.tab === tab;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-selected', active ? 'true' : 'false');
    });
}

// Appelé au rendu du bloc, avant setFieldsElements() : la Disposition doit déjà être là pour être remplie
function obwpSetupBlockTabs(block, root) {
    if (block.unknown) return;
    block.legacyStyleFields = obwpRemoveLegacyStyleFields(root);

    // Où se trouvent les champs : le corps du bloc, sinon le bloc lui-même (conteneur), sinon tout le HTML (Maps)
    const admin = root.querySelector(':scope > .obwp-block-admin');
    const host = admin ? (admin.querySelector(':scope > .obwp-block-body') || admin) : root;
    const header = admin ? admin.querySelector(':scope > .obwp-block-header') : null;

    const content = document.createElement('div');
    content.className = 'obwp-pane obwp-pane-content';
    Array.from(host.childNodes).forEach(node => {
        if (node !== header) content.appendChild(node);
    });
    const layoutField = obwpBuildLayoutField(block);
    if (layoutField) content.prepend(layoutField);
    host.appendChild(content);
    block.contentPane = content;

    block.styleSections = obwpStyleSections(block);
    if (!block.styleSections.length) return; // rien à régler pour cet utilisateur : pas d'onglets

    const bar = document.createElement('div');
    bar.className = 'obwp-tabs';
    bar.setAttribute('role', 'tablist');
    [['content', 'Contenu'], ['style', 'Style']].forEach(([tab, text]) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'obwp-tab';
        btn.dataset.tab = tab;
        btn.setAttribute('role', 'tab');
        btn.textContent = text;
        btn.addEventListener('click', () => obwpShowBlockTab(block, tab));
        bar.appendChild(btn);
        if (tab === 'style') block.styleTabBtn = btn;
    });
    host.insertBefore(bar, content);
    block.tabsBar = bar;
    obwpShowBlockTab(block, 'content');
    obwpUpdateStyleTabDot(block);
}

function renderBlock(blockInstance) {
    const parentDOM = blockInstance.parent?.DOM.querySelector('.inner-' + blockInstance.parent.type)
        || blockInstance.parent?.DOM;

    const singleBlockContainer = document.createElement('div');
    singleBlockContainer.classList.add('block-item');
    singleBlockContainer.id = blockInstance.id;

    // Inject HTML
    singleBlockContainer.insertAdjacentHTML('beforeend', blockInstance.html);
    // Onglets Contenu / Style, Disposition (et retrait des anciens champs système d'un admin.php enfant)
    obwpSetupBlockTabs(blockInstance, singleBlockContainer);

    // Ce qui reste des anciens cadres d'options dans un admin.php enfant : masqué sans la capacité
    // obwp_advanced_options, comme avant (aussi vérifié à la sauvegarde)
    if (!canAdvancedOptions) {
        const advancedOptions = singleBlockContainer.querySelectorAll('.obwp-advanced-options');
        for (const el of advancedOptions) {
            el.style.display = 'none';
        }
        // Réglages système (disposition, contexte couleur, pleine largeur) : réservés aux options avancées.
        // Sauf le conteneur, dont les réglages suivent le droit « Mise en page des conteneurs ».
        if (blockInstance.type !== 'container') {
            for (const el of singleBlockContainer.querySelectorAll('.obwp-system-options, .obwp-full-width-option')) {
                el.style.display = 'none';
            }
        }
    }

    blockInstance.DOM = singleBlockContainer;
    if (obwpIsHiddenBlock(blockInstance)) singleBlockContainer.classList.add('obwp-hidden-block');

    // Icône du bloc (config.json) devant son nom, comme dans le sélecteur et le sommaire
    const header = singleBlockContainer.querySelector(':scope > .obwp-block-admin > .obwp-block-header');
    if (header) {
        const icon = document.createElement('span');
        icon.className = 'dashicons dashicons-' + obwpBlockIconName(blockInstance) + ' obwp-block-icon';
        header.prepend(icon);

        // Renommer (ouvert à tous) : crayon au survol de l'en-tête
        const title = header.querySelector(':scope > .obwp-block-title');
        if (title && !blockInstance.unknown) {
            const renameBtn = document.createElement('button');
            renameBtn.type = 'button';
            renameBtn.className = 'obwp-rename-btn';
            renameBtn.title = 'Renommer ce bloc';
            renameBtn.setAttribute('aria-label', 'Renommer ce bloc');
            renameBtn.innerHTML = '<span class="dashicons dashicons-edit"></span>';
            renameBtn.addEventListener('click', (e) => {
                e.stopPropagation(); // pas de repli de l'en-tête
                obwpStartRename(blockInstance);
            });
            title.after(renameBtn);
        }

        // Afficher / masquer sur le site (droit de structure, comme supprimer) : œil à droite de l'en-tête
        if (canManageBlocks && !blockInstance.unknown) {
            const visibilityBtn = document.createElement('button');
            visibilityBtn.type = 'button';
            visibilityBtn.className = 'obwp-visibility-btn';
            visibilityBtn.addEventListener('click', (e) => {
                e.stopPropagation(); // pas de repli de l'en-tête
                obwpSetBlockHidden(blockInstance, !blockInstance.hidden);
            });
            // Copier (à coller sur une autre page, depuis « Ajouter un bloc ») et enregistrer comme modèle,
            // dans l'en-tête au survol comme l'œil (la colonne d'actions allongerait les blocs repliés)
            const copyBtn = obwpActionButton('obwp-header-action obwp-copy-btn', 'clipboard', 'Copier ce bloc (à coller sur cette page ou une autre)', (e) => {
                e.stopPropagation();
                obwpCopyBlock(blockInstance);
            });
            const templateBtn = obwpActionButton('obwp-header-action obwp-template-btn', 'star-empty', 'Enregistrer comme modèle', (e) => {
                e.stopPropagation();
                obwpSaveAsTemplate(blockInstance);
            });
            // Avant la flèche de repli si elle est déjà là
            const toggle = header.querySelector(':scope > .obwp-accordion-toggle');
            if (toggle) toggle.before(copyBtn, templateBtn, visibilityBtn);
            else header.append(copyBtn, templateBtn, visibilityBtn);
            obwpSetBlockHidden(blockInstance, blockInstance.hidden, false); // icône et libellé du bouton
        }
    }

    addUIElements(blockInstance);

    // Insertion à sa place dans le DOM : avant le bloc qui le suit dans le parent (sinon à la fin)
    const siblings = blockInstance.parent?.children ?? [];
    const nextBlock = siblings[siblings.indexOf(blockInstance) + 1];
    if (nextBlock && nextBlock.DOM && nextBlock.DOM.parentNode === parentDOM) {
        parentDOM.insertBefore(singleBlockContainer, nextBlock.DOM);
    } else {
        parentDOM.appendChild(singleBlockContainer);
    }


    blockInstance.setListener();
    if (blockInstance.type === 'container') {
        containerBlock(blockInstance);
    }

    // Set Textareas ready for WYSIWYG and give IDs
    const textareas = singleBlockContainer.querySelectorAll('textarea');
    textareas.forEach(textarea => {
        textarea.id = uniqueID('wys');
        blockInstance.wys.push(textarea);
        textarea.dataset.blockId = blockInstance.id;
    });
}

addBlockBtn.addEventListener('click', () => {
    openBlockPicker(obwpPickHandler(pageRoot));
});

//=============================================================================================================================================================
//                                                                        4. CONTAINER BLOCK
//=============================================================================================================================================================

function containerBlock(blockInstance) {
    const containerDOM = blockInstance.DOM;
    const containerBlockSelector = containerDOM.querySelector("#block-type-selector");
    const containerAddBtn = containerDOM.querySelector(".container-btn");

    // L'ancienne liste déroulante est remplacée par le sélecteur de blocs
    if (containerBlockSelector) containerBlockSelector.parentElement.style.display = 'none';
    // Sans droit de structure : pas d'ajout dans le conteneur
    if (!canManageBlocks) {
        containerAddBtn.style.display = 'none';
    }
    // Sans le droit « Mise en page des conteneurs » : conteneur allégé, un simple cadre avec ses blocs.
    // Disposition, pleine largeur et texture masquées (aussi verrouillées à la sauvegarde, obwp_get_layout_fields())
    if (!canContainerLayout) {
        blockInstance.DOM.classList.add('obwp-container-simple');
        const systemOptions = containerDOM.querySelector('.obwp-system-options');
        if (systemOptions) {
            if (!canManageBlocks) {
                systemOptions.style.display = 'none';
            } else {
                // On garde seulement le bouton « Ajouter un bloc »
                Array.from(systemOptions.children).forEach(el => {
                    if (el !== containerAddBtn) el.style.display = 'none';
                });
            }
        }
    }

    containerAddBtn.addEventListener('click', () => {
        openBlockPicker(obwpPickHandler(blockInstance), blockInstance.displayName);
    })
}



//=============================================================================================================================================================
//                                                                        5. TINY MCE WYSIWYG
//=============================================================================================================================================================

// Collé dans TinyMCE : on garde la structure de base (paragraphes, titres, gras, italique, liens, listes)
// et on retire styles, classes, polices, images et balises parasites qui cassent le style du site.
// Ne s'applique qu'au collé : le contenu déjà saisi (couleurs, alignements de la barre d'outils) n'est pas touché.
const OBWP_PASTE_ALLOWED_TAGS = ['P', 'BR', 'H2', 'H3', 'H4', 'STRONG', 'B', 'EM', 'I', 'U', 'S', 'A', 'UL', 'OL', 'LI', 'BLOCKQUOTE'];
const OBWP_PASTE_RENAMED_TAGS = { H1: 'H2', H5: 'H4', H6: 'H4' };

function obwpCleanPastedNode(root) {
    // Supprimés avec leur contenu
    root.querySelectorAll('style, script, meta, link, title, img, svg, iframe, object').forEach(el => el.remove());

    // Du plus profond au plus haut, pour pouvoir déballer sans casser le parcours
    Array.from(root.querySelectorAll('*')).reverse().forEach(el => {
        let tag = el.tagName;

        // Titres hors h2-h4 ramenés au plus proche ; div sans bloc à l'intérieur = paragraphe
        let newTag = OBWP_PASTE_RENAMED_TAGS[tag] || null;
        if (tag === 'DIV' && !el.querySelector('p, div, h1, h2, h3, h4, h5, h6, ul, ol, blockquote')) {
            newTag = 'P';
        }

        // Google Docs : tout le collé est enveloppé dans un <b> « normal », et le gras/italique est en style sur des span
        const style = el.getAttribute('style') || '';
        if (tag === 'B' && (/^docs-internal-guid/.test(el.id) || /font-weight:\s*(normal|400)/i.test(style))) {
            el.replaceWith(...el.childNodes);
            return;
        }
        if (tag === 'SPAN') {
            if (/font-weight:\s*(bold|[6-9]00)/i.test(style)) newTag = 'STRONG';
            else if (/font-style:\s*italic/i.test(style)) newTag = 'EM';
        }
        if (newTag) {
            const replacement = document.createElement(newTag.toLowerCase());
            while (el.firstChild) replacement.appendChild(el.firstChild);
            el.replaceWith(replacement);
            el = replacement;
            tag = newTag;
        }

        // Balise non autorisée (span, font, table, div...) : on garde le contenu, pas la balise
        if (!OBWP_PASTE_ALLOWED_TAGS.includes(tag)) {
            el.replaceWith(...el.childNodes);
            return;
        }

        // Balise autorisée : on retire tous les attributs (style, class, id, face, color...), sauf un href sûr
        for (const attr of Array.from(el.attributes)) {
            const keepHref = tag === 'A' && attr.name === 'href'
                && /^(https?:|mailto:|tel:|\/|#)/i.test(attr.value.trim());
            if (!keepHref) el.removeAttribute(attr.name);
        }
    });
}

const obwpPasteConfig = {
    // gardés jusqu'au nettoyage pour convertir le gras/italique de Google Docs, puis retirés
    paste_webkit_styles: 'font-weight font-style',
    paste_remove_styles_if_webkit: true,
    paste_postprocess: (plugin, args) => obwpCleanPastedNode(args.node)
};

function initTinyFor(container) {
    const editors = container.querySelectorAll('textarea.wysiwyg, textarea.wysiwyg-h2, textarea.wysiwyg-h3');

    editors.forEach(textarea => {

        // TinyMCE a besoin d'un id unique, sinon il bug
        if (!textarea.id) {
            textarea.id = uniqueID('wys');
        }

        // Déjà initialisé ? Alors on saute
        if (tinymce.get(textarea.id)) {
            return;
        }

        // Choix de la config en fonction de la classe
        let config = {
            target: textarea,
            menubar: false,
            forced_root_block: 'p',    // défaut pour .wysiwyg
            plugins: 'textcolor link lists',
            toolbar: 'undo redo removeformat | bold italic underline strikethrough link | alignleft aligncenter alignright alignjustify | bullist numlist forecolor',
            textcolor_map: obwpTinyColorMap(),
            textcolor_cols: 4,
            min_height: 150
        };

        if (textarea.classList.contains('wysiwyg-h2')) {
            config = {
                target: textarea,
                menubar: true,
                forced_root_block: 'h2',
                plugins: 'textcolor link',
                toolbar: 'undo redo removeformat | bold italic underline strikethrough link | alignleft aligncenter alignright | forecolor',
                textcolor_map: obwpTinyColorMap(),
                textcolor_cols: 4,
                min_height: 60,
                cleanup: true,
                verify_html: true
            };
        }
        else if (textarea.classList.contains('wysiwyg-h3')) {
            config = {
                target: textarea,
                menubar: false,
                forced_root_block: 'h3',
                plugins: 'textcolor link',
                toolbar: 'undo redo removeformat | bold italic underline strikethrough link | alignleft aligncenter alignright | forecolor',
                textcolor_map: obwpTinyColorMap(),
                textcolor_cols: 4,
                min_height: 60
            };
        }

        // Nettoyage du collé (Word, Google Docs, sites web...) pour tous les éditeurs
        config.plugins += ' paste';
        Object.assign(config, obwpPasteConfig);
        // Mode sombre de la zone d'écriture (actif seulement avec la classe obwp-dark)
        config.content_style = OBWP_TINY_DARK_STYLE;
        // Titres : on colle en texte brut
        if (textarea.classList.contains('wysiwyg-h2') || textarea.classList.contains('wysiwyg-h3')) {
            config.paste_as_text = true;
        }

        const tinyInit = tinymce.init(config);
        obwpTinyInits.push(tinyInit);
        tinyInit.then(editors => {
            const editor = editors[0];
            if (editor && !editor._listenersAdded) {
                editor._listenersAdded = true;
                obwpApplyDarkModeToEditor(editor, document.documentElement.classList.contains('obwp-dark'));
                obwpRefreshDarkTextRules(editor);
                editor.on('SetContent NodeChange change keyup undo redo', () => obwpRefreshDarkTextRules(editor));
                // Raccourci d'enregistrement aussi dans l'iframe de TinyMCE (prepend : avant la gestion d'Entrée de TinyMCE)
                editor.on('keydown', e => obwpSaveShortcut(e), true);
                // 'change' n'arrive qu'aux pauses de frappe / au blur et NodeChange pas à chaque lettre :
                // on synchronise aussi à chaque frappe (input, keyup) et sur annuler/rétablir
                editor.on('change NodeChange input keyup undo redo', () => setupTinyMCE(editor));
                // Vraies modifications (frappe, mise en forme, collé, annuler/rétablir) : alerte avant de quitter
                editor.on('input change undo redo', () => markUnsaved());
            }
        });
    });
}



function setupTinyMCE(editor) {
    let blockId;
    if (!editor.targetElm.dataset.blockId) {
        blockId = blockInstance.id; // ou ce que tu utilises
    } else {
        blockId = editor.targetElm.dataset.blockId;
    }
    const content = editor.getContent();
    const fieldName = editor.targetElm.name;
    
    // Tu peux retrouver ton block:
    const blockInstance = findObjectByID(blockId, pageRoot);
    
    if (blockInstance && blockInstance.values) {
        const selectedLang = langSelector.value;
        
        blockInstance.values[fieldName] = blockInstance.values[fieldName] ?? {};
        blockInstance.values[fieldName][selectedLang] = content;
    }

    const JSON = exportPageJSON(false); // NodeChange ≠ modification : l'alerte vient des événements de markUnsaved()
    refreshSideJSON(JSON);
}

function setTinyContentWhenReady(editor, value) {
    if (editor.initialized) {
        editor.setContent(value);
        // Le contenu chargé devient l'état de départ : sinon TinyMCE déclenche 'change' au premier blur
        // (fausse alerte « modifications non enregistrées ») et Ctrl+Z viderait le champ
        editor.undoManager.clear();
        editor.undoManager.add();
        return;
    }

    // Loop jusqu'à ce qu'il soit prêt
    setTimeout(() => setTinyContentWhenReady(editor, value), 30);
}

//=============================================================================================================================================================
//                                                                        6. WP IMPORT IMAGES
//=============================================================================================================================================================

// WP IMPORT IMAGES
jQuery(document).ready(function($){
    $('body').on('click', '.select-media, .hero-image', function(e){
        e.preventDefault();

        const trigger = $(this);
        const wpMediaImport = trigger.closest('.block-field');
        const imgPreviewContainer = wpMediaImport.find('.preview-container');
        const isGallery = wpMediaImport.data('multiple') || false;

        // Récupérer les URLs déjà sélectionnées
        const blockItem = wpMediaImport.closest('.block-item');
        const blockId = blockItem.attr('id');
        const block = findObjectByID(blockId);
        const field = wpMediaImport.data('name');
        const existingValue = block?.values[field];
        const existingUrls = existingValue
            ? (Array.isArray(existingValue) ? existingValue : [existingValue])
            : [];

        const mediaFrame = wp.media({
            title: 'Choisir une image' + (isGallery ? 's' : ''),
            button: { text: 'Utiliser cette image' + (isGallery ? 's' : '') },
            multiple: isGallery
        });

        // Pré-sélectionner les images existantes à l'ouverture
        mediaFrame.on('open', function() {
            if (!existingUrls.length) return;

            $.ajax({
                url: php.ajaxurl,
                type: 'POST',
                data: {
                    action: 'obwp_get_attachment_ids',
                    urls: existingUrls
                },
                success: function(response) {
                    if (!response.success) return;
                    const selection = mediaFrame.state().get('selection');
                    response.data.forEach(function(id) {
                        const attachment = wp.media.attachment(id);
                        attachment.fetch();
                        selection.add(attachment);
                    });
                }
            });
        });

        // Button Choose an image
        mediaFrame.on('select', function(){
            const selection = mediaFrame.state().get('selection').toArray();
            const urls = selection.map(att => att.toJSON().url);
            
            const blockItem = wpMediaImport.closest('.block-item');
            if (!blockItem.length) {
                console.error('No .block-item found for media import');
                return;
            }
            
            const blockId = blockItem.attr('id');
            if (!blockId) {
                console.error('No ID found on .block-item');
                return;
            }
            
            const block = findObjectByID(blockId);
            if (!block) {
                console.error('Block not found for ID:', blockId);
                return;
            }
            
            const field = wpMediaImport.data('name');
            if (Array.isArray(block.fields)) {                
                if (block.fields.includes(field)) {
                    const value = (urls.length < 2) ? urls[0] : urls;
                    block.values[field] = value;
                    
                    if (imgPreviewContainer.length) {
                        renderPreview(imgPreviewContainer, urls, blockId, field);
                    }
                }
            } else {
                if (Object.keys(block.fields).includes(field)) {
                    const value = (urls.length < 2) ? urls[0] : urls;
                    block.values[field] = value;
                    
                    if (imgPreviewContainer.length) {
                        renderPreview(imgPreviewContainer, urls, blockId, field);
                    }
                }
            }

            const pageJSON = exportPageJSON();
            refreshSideJSON(pageJSON);
        });

        mediaFrame.open();
    });
});

// Display preview images at INIT (et pour les blocs dupliqués : obwpRenderPreviews(copy.DOM))
function obwpRenderPreviews(root) {
    const $ = jQuery;
    $(root).find('.block-field').each(function(){
        const wpMediaImport = $(this);
        const imgPreviewContainer = wpMediaImport.find('.preview-container');
        const blockItem = wpMediaImport.closest('.block-item');
        if (!blockItem.length) {
            console.warn('No .block-item found for', wpMediaImport);
            return;
        }
        const blockId = blockItem.attr('id');
        if (!blockId) {
            console.warn('No ID found on .block-item', blockItem);
            return;
        }
        const block = findObjectByID(blockId);
        if (!block) {
            console.warn('Block not found for ID:', blockId);
            return;
        }
        const fieldName = wpMediaImport.data('name');
        if (Object.keys(block.fields).includes(fieldName)) {
            const value = block.values[fieldName];
            if (!value) return;
            const urls = Array.isArray(value) ? value : [value];
            if (imgPreviewContainer.length) {
                renderPreview(imgPreviewContainer, urls, blockId, fieldName);
            }
        }
    });
}
jQuery(document).ready(function(){
    obwpRenderPreviews(document);
});

function renderPreview(container, urls, blockId, fieldName) {
    const $ = jQuery;
    const cleanUrls = urls.filter(u => u && u.trim() !== "");
    container.empty();
    cleanUrls.forEach(url => {
        const imgWrapper = $('<div>').css({ display: 'inline-block', position: 'relative', margin: '5px' });
        $('<img>').attr('src', url).css({ width: '80px' }).appendTo(imgWrapper);
        $('<span>').text('×')
            .css({
                position: 'absolute',
                top: '0',
                right: '0',
                cursor: 'pointer',
                color: 'red',
                background: '#fff',
                borderRadius: '50%',
                padding: '0 5px',
                fontWeight: 'bold'
            })
            .appendTo(imgWrapper)
            .on('click', function() {
                const block = findObjectByID(blockId);
                let currentUrls = Array.isArray(block.values[fieldName])
                    ? block.values[fieldName]
                    : [block.values[fieldName]];
                currentUrls = currentUrls.filter(u => u && u.trim() !== "" && u !== url);
                block.values[fieldName] = currentUrls.length === 1 ? currentUrls[0] : currentUrls;
                renderPreview(container, currentUrls, blockId, fieldName);
                const pageJSON = exportPageJSON();
                refreshSideJSON(pageJSON);
            });
        container.append(imgWrapper);
    });
    container.show();
}


//=============================================================================================================================================================
//                                                                        7. OTHER OPTIONS
//=============================================================================================================================================================

// Dynamic Fields
function addFieldBtn(blockInstance) {
    const parentDOM = blockInstance.DOM;
    const addFieldBtns = parentDOM.querySelectorAll('.add-field');
    
    if (!addFieldBtns.length) return;
    
    addFieldBtns.forEach(btn => {
        const fieldBaseName = btn.dataset.fieldName; // ex: "video_link"
        // 'notrad' si config.json (ou l'attribut du bouton, ou staticFields) dit que le champ n'est pas traduit
        const fieldTrad = isFieldStatic(blockInstance, fieldBaseName, btn) ? 'notrad' : btn.dataset.fieldTrad;

        // Initialiser la structure si elle n'existe pas
        if (!blockInstance.addFieldBtns[fieldBaseName]) {
            blockInstance.addFieldBtns[fieldBaseName] = {
                btn,
                fields: []
            };
        }
        
        // Recréer les champs existants depuis values
        const existingFields = Object.keys(blockInstance.values).filter(key => 
            key.startsWith(fieldBaseName + '_')
        );
        
        existingFields.forEach(fullFieldName => {
            const indexMatch = fullFieldName.match(/_(\d+)$/);
            if (indexMatch) {
                const index = parseInt(indexMatch[1]);
                createFieldElement(btn, fieldBaseName, index, blockInstance, parentDOM, fieldTrad);
            }
        });
        
        // Gérer l'ajout de nouveaux champs (une seule fois par bouton)
        if (btn.dataset.listenerAdded) return;
        btn.dataset.listenerAdded = 'true';

        btn.addEventListener('click', (e) => {
            e.preventDefault();
            
            // Trouver le prochain index disponible (après le plus grand, au cas où un champ a été supprimé)
            const fields = blockInstance.addFieldBtns[fieldBaseName].fields;
            const usedIndexes = fields.map(el => parseInt(el.name.match(/_(\d+)$/)[1]));
            const nextIndex = usedIndexes.length ? Math.max(...usedIndexes) + 1 : 0;
            
            createFieldElement(btn, fieldBaseName, nextIndex, blockInstance, parentDOM, fieldTrad);
            
            // Forcer la mise à jour du JSON
            const JSON = exportPageJSON();
            refreshSideJSON(JSON);
        });
    });
}

function createFieldElement(btn, fieldBaseName, index, blockInstance, parentDOM, fieldTrad) {
    const fields = blockInstance.addFieldBtns[fieldBaseName].fields;
    const fullFieldName = fieldBaseName + '_' + index;
    
    // Vérifier si le champ existe déjà (éviter les doublons)
    if (fields.some(el => el.name === fullFieldName)) {
        return;
    }
    
    const parent = parentDOM.querySelector('.added-fields');
    if (!parent) {
        console.error('Container .added-fields introuvable pour', blockInstance.type);
        return;
    }
    
    let newEl;
    
    switch (btn.dataset.fieldType) {
        case 'input':
            // Créer un wrapper pour pouvoir ajouter un bouton de suppression
            const wrapper = document.createElement('div');
            wrapper.classList.add('dynamic-field-wrapper');
            wrapper.style.display = 'flex';
            wrapper.style.gap = '0.5rem';
            wrapper.style.alignItems = 'center';
            
            newEl = document.createElement('input');
            newEl.type = 'text';
            newEl.name = fullFieldName;
            newEl.placeholder = btn.dataset.fieldPlaceholder + ' ' + (index + 1);
            
            // Récupérer la valeur existante
            if (fieldTrad === "notrad") {
                newEl.value = blockInstance.values[fullFieldName] ?? '';
            } else {
                const langValue = blockInstance.values[fullFieldName];
                newEl.value = (langValue && langValue[selectedLang]) ? langValue[selectedLang] : '';
            }
            
            // Bouton de suppression
            const deleteBtn = document.createElement('button');
            deleteBtn.type = 'button';
            deleteBtn.innerHTML = '✕';
            deleteBtn.style.cssText = 'padding: 0.45rem 0.75rem; background: #dc3545; color: white; border: none; border-radius: 4px; cursor: pointer;';
            deleteBtn.addEventListener('click', () => {
                // Supprimer du DOM
                wrapper.remove();
                
                // Supprimer du tableau fields
                const fieldIndex = fields.indexOf(newEl);
                if (fieldIndex > -1) {
                    fields.splice(fieldIndex, 1);
                }
                
                // Supprimer des values
                delete blockInstance.values[fullFieldName];
                
                // Mettre à jour le JSON
                const JSON = exportPageJSON();
                refreshSideJSON(JSON);
            });
            
            wrapper.appendChild(newEl);
            wrapper.appendChild(deleteBtn);
            parent.appendChild(wrapper);
            break;
            
        case 'textarea':
            // À implémenter si nécessaire
            break;
            
        default:
            console.warn('Type de champ inconnu:', btn.dataset.fieldType);
            return;
    }
    
    // Ajouter aux champs trackés
    fields.push(newEl);
    
    // Ajouter aux staticFields si notrad
    if (fieldTrad === "notrad" && !staticFields.includes(fullFieldName)) {
        staticFields.push(fullFieldName);
    }
}