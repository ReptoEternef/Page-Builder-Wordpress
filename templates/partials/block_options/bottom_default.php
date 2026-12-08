<?php
/**
 * @var object $block
 */
?>

<!-- Custom CSS -->
<?php if (in_array('custom_css', $block->fields)): ?>
<div class="obwp-advanced-options">
    <input type="text" name="custom_css" placeholder="Custom CSS" class="obwp-input-full">
</div>
<?php endif; ?>

<!-- Custom Classes -->
<?php if (!empty($block->option_fields) && in_array('css_classes', $block->option_fields)): ?>
<div class="obwp-advanced-options">
    <input type="text" name="css_classes" placeholder="Add classes" class="obwp-input-full" data-field-trad="notrad">
</div>
<?php endif; ?>

<!-- Full Width Checkbox -->
<?php if (in_array('full-width', $block->fields)): ?>
<div class="obwp-full-width-option">
    <label class="obwp-checkbox-label">
        <input type="checkbox" name="full-width">
        <span class="prevent-select change-cursor">Pleine largeur</span>
    </label>
</div>
<?php endif; ?>