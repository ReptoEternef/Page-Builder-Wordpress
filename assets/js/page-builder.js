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
        openBlockPicker(type => {
            const index = parent.children.indexOf(blockInstance) + (position === 'after' ? 1 : 0);
            revealBlock(addBlock(parent, type, index));
        }, targetName);
    });

    zone.appendChild(btn);
    return zone;
}

// Copie d'un bloc (valeurs, champs ajoutés et blocs enfants), insérée juste en dessous, avec de nouveaux IDs
function duplicateBlock(blockInstance) {
    if (!canManageBlocks || blockInstance.unknown || !blockInstance.parent) return null;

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

        sessionStorage.setItem(OBWP_RESTORE_KEY, JSON.stringify({
            time: Date.now(),
            scrollY: window.scrollY,
            anchorId: anchor ? anchor.id : null,
            anchorTop: anchor ? anchor.getBoundingClientRect().top : 0,
            collapsed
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

// onPick(type) est appelé avec le type choisi. targetName : nom du conteneur où l'on ajoute (affiché dans le titre).
function openBlockPicker(onPick, targetName = '') {
    if (!canManageBlocks) return;

    const dialog = document.createElement('dialog');
    dialog.className = 'obwp-dialog obwp-picker';
    dialog.innerHTML = '<div class="obwp-dialog-inner">'
        + '<div class="obwp-picker-head">'
        + '<h2 class="obwp-dialog-title"></h2>'
        + '<button type="button" class="obwp-picker-close" aria-label="Fermer">✕</button>'
        + '</div>'
        + '<input type="search" class="obwp-picker-search" placeholder="Rechercher un bloc...">'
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
    [...groups, others].filter(group => group.blocks.length).forEach(group => {
        group.blocks.sort((a, b) => String(a.display_name).localeCompare(String(b.display_name), 'fr'));

        const section = document.createElement('section');
        section.className = 'obwp-picker-group';
        const heading = document.createElement('h3');
        heading.textContent = group.label;
        const grid = document.createElement('div');
        grid.className = 'obwp-picker-grid';

        group.blocks.forEach(block => {
            const card = document.createElement('button');
            card.type = 'button';
            card.className = 'obwp-picker-card';
            card.dataset.search = obwpNormalizeSearch(block.display_name + ' ' + (block.description || '') + ' ' + block.type);

            const icon = document.createElement('span');
            icon.className = 'dashicons dashicons-' + String(block.icon || 'screenoptions').replace(/[^a-z0-9-]/gi, '');
            const name = document.createElement('strong');
            name.textContent = block.display_name;
            const desc = document.createElement('span');
            desc.className = 'obwp-picker-desc';
            desc.textContent = block.description || '';

            card.append(icon, name, desc);
            card.addEventListener('click', () => {
                dialog.close();
                onPick(block.type);
            });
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
            section.querySelectorAll('.obwp-picker-card').forEach(card => {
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
        const first = dialog.querySelector('.obwp-picker-card:not([hidden])');
        if (first) first.click();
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

// CSS personnalisé : toujours une zone de texte sur plusieurs lignes (beaucoup d'admin.php, y compris
// dans les thèmes enfants, ont encore un input sur une ligne), repliée dans un <details> pour gagner de la place.
// Appelé avant setFieldsElements() : c'est la zone de texte qui est retrouvée par son name.
function obwpSetupCustomCssField(blockDOM) {
    blockDOM.querySelectorAll('input[name="custom_css"], textarea[name="custom_css"]').forEach(field => {
        if (field.closest('.obwp-css-toggle')) return;

        let textarea = field;
        if (field.tagName === 'INPUT') {
            textarea = document.createElement('textarea');
            for (const attr of field.attributes) {
                if (attr.name !== 'type' && attr.name !== 'value') textarea.setAttribute(attr.name, attr.value);
            }
            field.replaceWith(textarea);
        }
        textarea.classList.add('obwp-css-textarea');
        textarea.rows = 6;
        textarea.spellcheck = false;
        // Le placeholder sert aussi au CSS (:placeholder-shown) pour signaler un champ rempli quand il est replié
        if (!textarea.placeholder) textarea.placeholder = 'Custom CSS';

        const details = document.createElement('details');
        details.className = 'obwp-css-toggle';
        const summary = document.createElement('summary');
        summary.textContent = 'CSS personnalisé';
        textarea.before(details);
        details.append(summary, textarea);

        // Classes CSS dans le même dépliage (leur cadre .obwp-advanced-options est retiré s'il devient vide)
        const classesField = blockDOM.querySelector('input[name="css_classes"]');
        if (classesField && !classesField.closest('.obwp-css-toggle')) {
            const oldWrapper = classesField.parentElement;
            classesField.classList.add('obwp-css-classes');
            details.appendChild(classesField);
            if (oldWrapper && oldWrapper.classList.contains('obwp-advanced-options') && !oldWrapper.children.length) {
                oldWrapper.remove();
            }
        }
    });
}

function renderBlock(blockInstance) {
    const parentDOM = blockInstance.parent?.DOM.querySelector('.inner-' + blockInstance.parent.type)
        || blockInstance.parent?.DOM;

    const singleBlockContainer = document.createElement('div');
    singleBlockContainer.classList.add('block-item');
    singleBlockContainer.id = blockInstance.id;

    // Inject HTML
    singleBlockContainer.insertAdjacentHTML('beforeend', blockInstance.html);
    obwpSetupCustomCssField(singleBlockContainer);

    // Options avancées masquées sans la capacité obwp_advanced_options (aussi vérifié à la sauvegarde)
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
            // Avant la flèche de repli si elle est déjà là
            const toggle = header.querySelector(':scope > .obwp-accordion-toggle');
            if (toggle) toggle.before(visibilityBtn);
            else header.appendChild(visibilityBtn);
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
    openBlockPicker(type => revealBlock(addBlock(pageRoot, type)));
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
        openBlockPicker(type => revealBlock(addBlock(blockInstance, type)), blockInstance.displayName);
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
            textcolor_map: [
                "EEEAE8", "light",
                "2E3F2C", "accented",
                "92C189", "color 2",
                "B1D8A9", "color 2 hover",
                "7A7A7A", "text",
                "5b6077", "light text",
                "1a1e31", "dark text",
            ],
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
                textcolor_map: [
                    "EEEAE8", "light",
                    "2E3F2C", "accented",
                    "92C189", "color 2",
                    "B1D8A9", "color 2 hover",
                    "7A7A7A", "text",
                    "5b6077", "light text",
                    "1a1e31", "dark text",
                ],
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
                textcolor_map: [
                    "EEEAE8", "light",
                    "2E3F2C", "accented",
                    "92C189", "color 2",
                    "B1D8A9", "color 2 hover",
                    "7A7A7A", "text",
                    "5b6077", "light text",
                    "1a1e31", "dark text",
                ],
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