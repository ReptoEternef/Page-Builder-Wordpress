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
    const parent = sideJSON.children[1];
    const tempEl = document.createElement('pre');
    JSONtextEl = tempEl;
    parent.appendChild(JSONtextEl);
    JSONtextEl.id = 'JSON-text-element';
}

function refreshSideJSON(innerText) {
    const parent = sideJSON.children[1];

    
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
        values: (block.values && !Array.isArray(block.values)) ? block.values : {},
        children: block.unknown
            ? (block.rawChildren ?? [])
            : (block.children?.map(child => serializeBlock(child)) ?? [])
    };
}

// markChanged = false pour les mises à jour qui ne viennent pas d'une action de l'utilisateur
// (NodeChange de TinyMCE : init, clic, déplacement du curseur)
function exportPageJSON(markChanged = true) {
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

    arrowsContainer.appendChild(upArrow);
    arrowsContainer.appendChild(downArrow);
    singleBlockContainer.insertBefore(arrowsContainer, singleBlockContainer.firstChild);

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
    singleBlockContainer.appendChild(deleteBtnContainer);
    //Creates a backup button in case it couldn't load Iconify
    if (icon.children.length === 0) {
        const backupDeleteBtn = document.createElement('button');
        backupDeleteBtn.innerHTML = 'X';
        icon.appendChild(backupDeleteBtn);
    }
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
        if (index <= 0) return; // déjà en haut

        // 1. Déplacer dans l’array (LOGIQUE)
        [siblings[index - 1], siblings[index]] = [siblings[index], siblings[index - 1]];

        // 2. Déplacer dans le DOM (VISUEL)
        const dom = this.DOM; // élément HTML du block
        const parentDOM = dom.parentNode;

        const previous = dom.previousElementSibling;
        if (previous) {
            parentDOM.insertBefore(dom, previous);
        }

        const JSON = exportPageJSON();
        refreshSideJSON(JSON);
    }


    moveDown() {
        const parent = this.parent;
        if (!parent) return;
        
        const siblings = parent.children;
        const index = siblings.indexOf(this);
        if (index >= siblings.length - 1) return; // déjà en bas
        
        // 1. Déplacer dans l’array
        [siblings[index + 1], siblings[index]] = [siblings[index], siblings[index + 1]];
        
        // 2. Déplacer dans le DOM
        const dom = this.DOM;
        const next = dom.nextElementSibling;
        
        if (next) {
            dom.parentNode.insertBefore(next, dom);
        }

        const JSON = exportPageJSON();
        refreshSideJSON(JSON);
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
    obwpSubmitting = true;
    const wasDirty = hasUnsavedChanges;
    // Envoi annulé par un autre script (validation...) : on rétablit la protection
    setTimeout(() => {
        if (e.defaultPrevented) {
            obwpSubmitting = false;
            hasUnsavedChanges = hasUnsavedChanges || wasDirty;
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

const pageRoot = new Block({
    type: 'root',
    id: 'root',
    DOM: {},
    children: []
});


function initPageBuilder() {
    obwpOptions = php.obwp_options;
    pageRoot.DOM = rootContainer;
    userRole = php.user_role;
    canManageBlocks = !!php.can_manage_blocks;
    canAdvancedOptions = !!php.can_advanced_options;

    // Sans droit de structure : pas de sélecteur ni de bouton d'ajout dans la barre d'outils
    if (!canManageBlocks) {
        addBlockBtn.style.display = 'none';
        blockTypeSelector.parentElement.style.display = 'none';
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

function initBlocks(block, parent) {
    const values = block.values;

    // Garder l'ID enregistré (les id HTML du front restent stables), sauf s'il manque ou est déjà pris
    let savedID = (typeof block.id === 'string' && block.id) ? block.id : null;
    if (savedID && usedBlockIDs.has(savedID)) {
        savedID = null;
    }
    const initBlock = addBlock(parent, block.type, null, savedID);
    usedBlockIDs.add(initBlock.id);

    initBlock.values = (!values || Array.isArray(values))
        ? {}
        : structuredClone(values);

    // Bloc inconnu : enfants conservés bruts, réexportés tels quels par serializeBlock()
    if (initBlock.unknown) {
        initBlock.rawChildren = structuredClone(block.children ?? []);
        return;
    }

    initBlock.setValues('fields');
    initBlock.setValues('option_fields');
    addFieldBtn(initBlock);

    for (const children of block.children ?? []) {
        initBlocks(children, initBlock);
    }
}

document.addEventListener('DOMContentLoaded', () => {
    initPageBuilder();
    initTinyFor(pageRoot.DOM);
    obwpRestorePosition();
});


langSelector.addEventListener('change', () => {
    selectedLang = langSelector.selectedOptions[0].value;
    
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

    debugBtn.addEventListener('click', () => {
        console.log(block);
    })


    const JSON = exportPageJSON();
    refreshSideJSON(JSON);

    return block;
}

function renderBlock(blockInstance) {
    const parentDOM = blockInstance.parent?.DOM.querySelector('.inner-' + blockInstance.parent.type)
        || blockInstance.parent?.DOM;

    const singleBlockContainer = document.createElement('div');
    singleBlockContainer.classList.add('block-item');
    singleBlockContainer.id = blockInstance.id;

    // Inject HTML
    singleBlockContainer.insertAdjacentHTML('beforeend', blockInstance.html);

    // Options avancées masquées sans la capacité obwp_advanced_options (aussi vérifié à la sauvegarde)
    if (!canAdvancedOptions) {
        const advancedOptions = singleBlockContainer.querySelectorAll('.obwp-advanced-options');
        for (const el of advancedOptions) {
            el.style.display = 'none';
        }
    }

    blockInstance.DOM = singleBlockContainer;

    addUIElements(blockInstance);

    parentDOM.appendChild(singleBlockContainer);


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
    const selectedBlock = blockTypeSelector.selectedOptions[0].value;
    addBlock(pageRoot, selectedBlock);
});

//=============================================================================================================================================================
//                                                                        4. CONTAINER BLOCK
//=============================================================================================================================================================

function containerBlock(blockInstance) {
    const containerDOM = blockInstance.DOM;
    const containerBlockSelector = containerDOM.querySelector("#block-type-selector");
    const containerAddBtn = containerDOM.querySelector(".container-btn");

    // Sans droit de structure : pas d'ajout dans le conteneur
    if (!canManageBlocks) {
        containerAddBtn.style.display = 'none';
        if (containerBlockSelector) containerBlockSelector.parentElement.style.display = 'none';
    }

    containerAddBtn.addEventListener('click', () => {
        const selectedBlock = containerBlockSelector.value;
        addBlock(blockInstance, selectedBlock);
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

// Display preview images at INIT
jQuery(document).ready(function($){
    $('.block-field').each(function(){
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