<?php
/* 
à remplir :
    > name des input (avec nom du field)
    > les value $data[] (sauf pour textarea)
    > dropdown : si autre que layout, bien mettre <option value="" disabled selected>-- Choisissez une option --</option>
*/
?>

<div class="obwp-block-admin inner-<?= $this->type ?>">
    <div class="obwp-block-header">
        <strong class="obwp-block-title"><?= $this->display_name ?></strong>
    </div>
    <div class="flex-row">

        <!-- Ajout de blocs (Disposition et réglages de style : construits par page-builder.js, onglets Contenu / Style) -->
        <div class="obwp-system-options">
            <?php obwp_dropdown_block_selector(obwp_get_library()); ?>
            <button type="button" class="container-btn">Ajouter un bloc</button>
        </div>
    </div>
</div>