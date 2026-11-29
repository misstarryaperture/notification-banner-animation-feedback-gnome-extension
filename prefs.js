import Adw from 'gi://Adw';
import Gdk from 'gi://Gdk';
import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk';
import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

const SCHEMA_ID = 'org.gnome.shell.extensions.notification-banner-animation-feedback';

function parseHexColor(hexStr) {
    const rgba = new Gdk.RGBA();
    if (!rgba.parse(hexStr)) {
        rgba.parse('#38bdf8');
    }
    return rgba;
}

function formatHexColor(rgba) {
    const r = Math.round(rgba.red * 255).toString(16).padStart(2, '0');
    const g = Math.round(rgba.green * 255).toString(16).padStart(2, '0');
    const b = Math.round(rgba.blue * 255).toString(16).padStart(2, '0');
    return `#${r}${g}${b}`;
}

export default class NotificationBannerAnimationFeedbackPreferences extends ExtensionPreferences {
    _loadSettings() {
        const schemaDir = this.dir.get_child('schemas').get_path();
        const source = Gio.SettingsSchemaSource.new_from_directory(
            schemaDir,
            Gio.SettingsSchemaSource.get_default(),
            false
        );
        const schema = source.lookup(SCHEMA_ID, true);
        return new Gio.Settings({settings_schema: schema});
    }

    fillPreferencesWindow(window) {
        const settings = this._loadSettings();

        const page = new Adw.PreferencesPage({
            title: 'General',
            icon_name: 'preferences-system-symbolic',
        });

        const group = new Adw.PreferencesGroup({
            title: 'Notification Urgency Feedback',
            description: 'Configure top gradient bar colors and low urgency visibility',
        });

        const lowToggleRow = new Adw.SwitchRow({
            title: 'Show animation for LOW urgency',
            subtitle: 'Display the top bar when low urgency notifications arrive',
        });
        settings.bind('show-low-on-banner', lowToggleRow, 'active', Gio.SettingsBindFlags.DEFAULT);
        group.add(lowToggleRow);

        const lowColorRow = new Adw.ActionRow({
            title: 'LOW urgency color',
            subtitle: 'Color used for low urgency notifications',
        });
        const lowColorBtn = new Gtk.ColorButton({
            rgba: parseHexColor(settings.get_string('low-color')),
            valign: Gtk.Align.CENTER,
        });
        lowColorBtn.connect('color-set', () => {
            settings.set_string('low-color', formatHexColor(lowColorBtn.get_rgba()));
        });
        lowColorRow.add_suffix(lowColorBtn);
        lowColorRow.activatable_widget = lowColorBtn;
        group.add(lowColorRow);

        const normalColorRow = new Adw.ActionRow({
            title: 'NORMAL urgency color',
            subtitle: 'Color used for normal urgency notifications',
        });
        const normalColorBtn = new Gtk.ColorButton({
            rgba: parseHexColor(settings.get_string('normal-color')),
            valign: Gtk.Align.CENTER,
        });
        normalColorBtn.connect('color-set', () => {
            settings.set_string('normal-color', formatHexColor(normalColorBtn.get_rgba()));
        });
        normalColorRow.add_suffix(normalColorBtn);
        normalColorRow.activatable_widget = normalColorBtn;
        group.add(normalColorRow);

        page.add(group);
        window.add(page);
    }
}
