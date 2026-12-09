<?php

abstract class OBWP_Block {
    public string $type;
    public string $display_name;
    public array $fields;
    public array $layouts;
    public array $values;
    public int $display_order;
    public string $id;
    public string $html;
    protected string $block_path;
    public array $options;
    public array $option_fields;
    // Réglages par champ venant de config.json, ex. ['address' => ['trad' => false]] (lus par page-builder.js)
    public array $field_settings = [];
    // Sélecteur de blocs (config.json : "category", "description", "icon" = nom de dashicon sans le préfixe).
    // Remplis par obwp_scan_blocks_directory(), pour ne pas toucher au constructeur de chaque bloc.
    public string $category = '';
    public string $description = '';
    public string $icon = '';
    // Icône selon la disposition (config.json : "layout_icons": { "horizontal": "columns" }), sinon $icon
    public array $layout_icons = [];
    // Écarts réglables dans l'onglet Style (config.json : "gaps", voir obwp_normalize_gaps())
    public array $gaps = [];
    // Bloc technique (config.json : "technique": true) : caché sans le droit « Blocs techniques »
    public bool $technique = false;

    public function __construct(
        $type,
        $display_name,
        $fields = [],
        $layouts = [],
        $values = [],
        $display_order = 0,
        $id = '',
        $options = [],
        $option_fields = []
        ) {
        $this->type = $type;
        $this->display_name = $display_name;
        $this->fields = $this->normalizeFieldList($fields);
        $this->layouts = $layouts;
        $this->values = is_array($values) ? $values : (array) $values;
        $this->display_order = $display_order;
        $this->id = $id;
        $this->options = $options;
        $this->option_fields = $this->normalizeFieldList($option_fields);

        // Déterminer le bon chemin (enfant prioritaire)
        $this->block_path = $this->resolveBlockPath();
    }

    /**
     * config.json : une entrée de "fields" / "option_fields" est soit un nom ("title"),
     * soit un objet {"name": "address", "trad": false}.
     * $this->fields reste une liste de noms (in_array() des admin.php, normalizeData()),
     * les réglages vont dans $this->field_settings.
     */
    protected function normalizeFieldList($list): array {
        $names = [];
        foreach ((array) $list as $entry) {
            if (is_array($entry)) {
                if (empty($entry['name'])) continue;
                $name = (string) $entry['name'];
                $settings = $entry;
                unset($settings['name']);
                $this->field_settings[$name] = $settings;
                $names[] = $name;
            } else {
                $names[] = (string) $entry;
            }
        }
        return $names;
    }

    // Résout le chemin du bloc (enfant > parent)
    protected function resolveBlockPath(): string {
        if (is_child_theme()) {
            $child_path = get_stylesheet_directory() . '/templates/blocks/' . $this->type;
            if (is_dir($child_path)) {
                return $child_path;
            }
        }
        
        return get_template_directory() . '/templates/blocks/' . $this->type;
    }

    protected function normalizeData(): array {
        $data = [];
        foreach ($this->fields as $field) {
            $data[$field] = $this->values[$field] ?? '';
        }
        return $data;
    }

    public function setValues($values) {
        $this->values = $values;
        return $this;
    }

    // Display block on site
    abstract public function renderFrontend($values);

    // Utilise $this->block_path au lieu de __DIR__
    public function getHTML() {
        ob_start();
        include $this->block_path . DIRECTORY_SEPARATOR . 'admin.php';
        return ob_get_clean();
    }

    public function generate_block_ID() {
        $id = uniqid();
        $this->id = 'block-' . $this->type . '-' . $id;
    }
    
    // Helper statique pour résoudre le chemin avant l'instanciation
    protected static function resolveBlockPathStatic($block_type): string {
        if (is_child_theme()) {
            $child_path = get_stylesheet_directory() . '/templates/blocks/' . $block_type;
            if (is_dir($child_path)) {
                return $child_path;
            }
        }
        
        return get_template_directory() . '/templates/blocks/' . $block_type;
    }
}