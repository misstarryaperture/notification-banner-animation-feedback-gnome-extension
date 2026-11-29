import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import St from 'gi://St';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as MessageTray from 'resource:///org/gnome/shell/ui/messageTray.js';

const URGENCY_HIGH_COLOR = '#facc15';
const URGENCY_HIGH_ACCENT = '#fef08a';
const URGENCY_CRITICAL_BLUSH_COLOR = '#ff0000';
const URGENCY_CRITICAL_BLUSH_ACCENT = '#ff4d4d';
const TOP_BAR_HEIGHT = 36;

export default class NotificationBannerAnimationFeedbackExtension extends Extension {
    enable() {
        this._settings = this.getSettings();
        this._sourceSignals = new Map();
        this._notifSignals = new Map();
        this._traySignals = [];
        this._monitorSignalId = null;
        this._hideTimeoutId = null;
        this._topBar = null;
        this._activeCount = 0;

        this._createTopBar();
        this._layoutTopBar();
        this._raiseTopBarZAxis();

        this._monitorSignalId = Main.layoutManager.connect('monitors-changed', () => {
            this._layoutTopBar();
            this._raiseTopBarZAxis();
        });

        this._connectTraySources();

        const trayAddId = Main.messageTray.connect('source-added', (_tray, source) => {
            this._connectSource(source);
        });
        this._traySignals.push({obj: Main.messageTray, id: trayAddId});
    }

    disable() {
        this._clearHideTimer();

        if (this._monitorSignalId) {
            Main.layoutManager.disconnect(this._monitorSignalId);
            this._monitorSignalId = null;
        }

        for (const {obj, id} of this._traySignals ?? []) {
            obj.disconnect(id);
        }
        this._traySignals = [];

        for (const [source, ids] of this._sourceSignals ?? []) {
            for (const id of ids) {
                source.disconnect(id);
            }
        }
        this._sourceSignals?.clear();

        for (const [notif, ids] of this._notifSignals ?? []) {
            for (const id of ids) {
                try {
                    notif.disconnect(id);
                } catch (_e) {
                }
            }
        }
        this._notifSignals?.clear();

        if (this._topBar) {
            this._topBar.remove_all_transitions();
            this._topBar.destroy();
            this._topBar = null;
        }

        this._activeCount = 0;
        this._settings = null;
    }

    _clearHideTimer() {
        if (this._hideTimeoutId) {
            GLib.source_remove(this._hideTimeoutId);
            this._hideTimeoutId = null;
        }
    }

    _createTopBar() {
        this._topBar = new St.Widget({
            reactive: false,
            can_focus: false,
            visible: false,
            opacity: 0,
        });
        Main.layoutManager.uiGroup.add_child(this._topBar);
    }

    _raiseTopBarZAxis() {
        if (!this._topBar) {
            return;
        }
        const parent = this._topBar.get_parent();
        if (!parent) {
            return;
        }
        parent.set_child_above_sibling(this._topBar, null);
    }

    _layoutTopBar() {
        if (!this._topBar) {
            return;
        }
        const monitor = Main.layoutManager.primaryMonitor;
        if (!monitor) {
            return;
        }
        this._topBar.set_position(monitor.x, monitor.y);
        this._topBar.set_size(monitor.width, TOP_BAR_HEIGHT);
    }

    _connectTraySources() {
        const sources = Main.messageTray.getSources?.() ?? [];
        for (const source of sources) {
            this._connectSource(source);
        }
    }

    _connectSource(source) {
        if (!source || this._sourceSignals.has(source)) {
            return;
        }

        const ids = [];

        const notifAddedId = source.connect('notification-added', (_src, notification) => {
            this._activeCount += 1;
            this._watchNotification(notification);
            this._showForUrgency(notification?.urgency ?? MessageTray.Urgency.NORMAL);
        });
        ids.push(notifAddedId);

        const destroyId = source.connect('destroy', () => {
            this._disconnectSource(source);
        });
        ids.push(destroyId);

        this._sourceSignals.set(source, ids);
    }

    _watchNotification(notification) {
        if (!notification || this._notifSignals.has(notification)) {
            return;
        }

        const ids = [];
        const onDismissed = () => {
            this._unwatchNotification(notification);
            this._activeCount = Math.max(0, this._activeCount - 1);
            if (this._activeCount === 0) {
                this._fadeOutLinear();
            }
        };

        for (const sigName of ['destroy', 'dismissed']) {
            try {
                const id = notification.connect(sigName, onDismissed);
                ids.push(id);
            } catch (_e) {
            }
        }

        if (ids.length > 0) {
            this._notifSignals.set(notification, ids);
        }
    }

    _unwatchNotification(notification) {
        const ids = this._notifSignals.get(notification);
        if (ids) {
            for (const id of ids) {
                try {
                    notification.disconnect(id);
                } catch (_e) {
                }
            }
            this._notifSignals.delete(notification);
        }
    }

    _disconnectSource(source) {
        const ids = this._sourceSignals.get(source);
        if (ids) {
            for (const id of ids) {
                source.disconnect(id);
            }
            this._sourceSignals.delete(source);
        }
    }

    _buildTopBandStyle(primaryColor, accentColor) {
        return `background-gradient-direction: vertical; background-gradient-start: ${primaryColor}; background-gradient-end: rgba(0, 0, 0, 0); border-bottom: 1px solid ${accentColor};`;
    }

    _resolveStyle(urgency) {
        if (urgency === MessageTray.Urgency.LOW) {
            const color = this._settings.get_string('low-color');
            return {
                show: this._settings.get_boolean('show-low-on-banner'),
                style: this._buildTopBandStyle(color, '#ffffff'),
                durationMs: 3500,
            };
        }

        if (urgency === MessageTray.Urgency.NORMAL) {
            const color = this._settings.get_string('normal-color');
            return {
                show: true,
                style: this._buildTopBandStyle(color, '#e0f2fe'),
                durationMs: 4500,
            };
        }

        if (urgency === MessageTray.Urgency.HIGH) {
            return {
                show: true,
                style: this._buildTopBandStyle(URGENCY_HIGH_COLOR, URGENCY_HIGH_ACCENT),
                durationMs: 6000,
            };
        }

        return {
            show: true,
            style: this._buildTopBandStyle(URGENCY_CRITICAL_BLUSH_COLOR, URGENCY_CRITICAL_BLUSH_ACCENT),
            durationMs: 8000,
        };
    }

    _fadeOutLinear() {
        this._clearHideTimer();
        if (!this._topBar || !this._topBar.visible) {
            return;
        }

        this._topBar.remove_all_transitions();
        this._topBar.ease({
            opacity: 0,
            duration: 280,
            mode: Clutter.AnimationMode.LINEAR,
            onComplete: () => {
                if (this._topBar && !this._topBar.is_finalized?.()) {
                    this._topBar.visible = false;
                }
            },
        });
    }

    _showForUrgency(urgency) {
        if (!this._topBar || !this._settings) {
            return;
        }

        const {show, style, durationMs} = this._resolveStyle(urgency);
        this._clearHideTimer();
        this._topBar.remove_all_transitions();

        if (!show) {
            this._topBar.opacity = 0;
            this._topBar.visible = false;
            return;
        }

        this._layoutTopBar();
        this._raiseTopBarZAxis();
        this._topBar.set_style(style);
        this._topBar.opacity = 0;
        this._topBar.visible = true;

        this._topBar.ease({
            opacity: 240,
            duration: 250,
            mode: Clutter.AnimationMode.LINEAR,
        });

        this._hideTimeoutId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, durationMs, () => {
            this._hideTimeoutId = null;
            this._activeCount = 0;
            this._fadeOutLinear();
            return GLib.SOURCE_REMOVE;
        });
    }
}
