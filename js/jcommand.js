(function ($) {
    "use strict";

    var state = null;
    var pending = [];
    var sequence = 0;
    var HISTORY_KEY = "jcommand.history";

    function isMac() {
        return /Mac|iPhone|iPad|iPod/.test(navigator.platform || "") || /Mac/.test(navigator.userAgent || "");
    }

    function isEditable(node) {
        if (!node || node.nodeType !== 1) {
            return false;
        }
        var name = node.nodeName;
        if (name === "INPUT" || name === "TEXTAREA" || name === "SELECT") {
            return true;
        }
        return $(node).is("[contenteditable=''], [contenteditable='true']");
    }

    function shortcutMatches(event, spec) {
        if (!spec || !event.key) {
            return false;
        }
        var parts = String(spec).toLowerCase().split("+");
        var key = parts.pop();
        var want = { mod: false, ctrl: false, meta: false, alt: false, shift: false };
        var index;
        for (index = 0; index < parts.length; index += 1) {
            if (Object.prototype.hasOwnProperty.call(want, parts[index]) || parts[index] === "mod") {
                want[parts[index]] = true;
            }
        }
        var pressed = event.key.toLowerCase();
        if (pressed === " ") {
            pressed = "space";
        }
        if (key === "esc") {
            key = "escape";
        }
        if (pressed !== key) {
            return false;
        }
        var mod = isMac() ? event.metaKey : event.ctrlKey;
        if (want.mod !== mod) {
            return false;
        }
        if (want.ctrl !== event.ctrlKey && !want.mod) {
            return false;
        }
        if (want.meta !== event.metaKey && !want.mod) {
            return false;
        }
        if (!want.mod && !want.ctrl && !want.meta && (event.metaKey || event.ctrlKey)) {
            return false;
        }
        if (want.shift !== event.shiftKey || want.alt !== event.altKey) {
            return false;
        }
        return true;
    }

    function formatShortcut(spec) {
        if (!spec) {
            return "";
        }
        var mac = isMac();
        return String(spec).split("+").map(function (part) {
            var token = part.toLowerCase();
            if (token === "mod") {
                return mac ? "⌘" : "Ctrl";
            }
            if (token === "shift") {
                return mac ? "⇧" : "Shift";
            }
            if (token === "alt") {
                return mac ? "⌥" : "Alt";
            }
            if (token === "enter") {
                return "↵";
            }
            return token.length === 1 ? token.toUpperCase() : token;
        }).join(mac ? "" : "+");
    }

    function keywordList(value) {
        if ($.isArray(value)) {
            return value.slice();
        }
        if (typeof value === "string") {
            return value.split(/\s+/).filter(Boolean);
        }
        return [];
    }

    function inferType(command) {
        if (command.children && command.children.length) {
            return "submenu";
        }
        if (command.arguments && command.arguments.length) {
            return "input";
        }
        if (command.url) {
            return "link";
        }
        if (command.element) {
            return "click";
        }
        if (command.event) {
            return "event";
        }
        if (command.text) {
            return "clipboard";
        }
        return "action";
    }

    function normalize(input, source) {
        var command = $.extend({
            id: "",
            title: "",
            group: "",
            icon: "",
            keywords: [],
            shortcut: "",
            url: "",
            action: null,
            type: "",
            children: null,
            arguments: null,
            when: null,
            enabled: null,
            confirm: null,
            priority: 0,
            element: null,
            description: "",
            method: "GET",
            text: "",
            event: "",
            className: "",
            target: "",
            data: null,
            sensitive: false,
            source: source || "api",
            disabled: false
        }, input || {});
        command.keywords = keywordList(command.keywords);
        if (!command.id) {
            sequence += 1;
            command.id = "jcommand-" + sequence;
        }
        if (!command.type) {
            command.type = inferType(command);
        }
        return command;
    }

    function published(command) {
        return {
            id: command.id,
            title: command.title,
            group: command.group,
            icon: command.icon,
            keywords: command.keywords.slice(),
            shortcut: command.shortcut,
            type: command.type,
            url: command.url,
            description: command.description
        };
    }

    function isVisible(command) {
        if (typeof command.when !== "function") {
            return true;
        }
        try {
            return !!command.when();
        } catch (error) {
            return false;
        }
    }

    function isEnabled(command) {
        if (command.disabled) {
            return false;
        }
        if (typeof command.enabled !== "function") {
            return true;
        }
        try {
            return !!command.enabled();
        } catch (error) {
            return false;
        }
    }

    function hasSensitiveArgument(command) {
        var specs = command.arguments || [];
        var index;
        if (command.sensitive) {
            return true;
        }
        for (index = 0; index < specs.length; index += 1) {
            if (specs[index].type === "password") {
                return true;
            }
        }
        return false;
    }

    function loadHistory() {
        try {
            return JSON.parse(window.localStorage.getItem(HISTORY_KEY) || "{}");
        } catch (error) {
            return {};
        }
    }

    function remember(command) {
        var all;
        var row;
        if (hasSensitiveArgument(command)) {
            return;
        }
        all = loadHistory();
        row = all[command.id] || { count: 0, last: 0, title: command.title };
        row.count += 1;
        row.last = Date.now();
        row.title = command.title;
        all[command.id] = row;
        try {
            window.localStorage.setItem(HISTORY_KEY, JSON.stringify(all));
        } catch (error) {
            return;
        }
    }

    function historyBoost(id) {
        var row = loadHistory()[id];
        var age;
        if (!row) {
            return 0;
        }
        age = Math.max(0, 15 - Math.floor((Date.now() - row.last) / 86400000));
        return age + Math.min(row.count, 10);
    }

    function scoreText(query, text) {
        var haystack;
        var needle;
        var initials;
        var index;
        var found = 0;
        var score = 0;
        var previous = -2;
        if (!query) {
            return 1;
        }
        haystack = String(text || "").toLowerCase();
        needle = query.toLowerCase();
        if (!haystack) {
            return 0;
        }
        if (haystack === needle) {
            return 100;
        }
        if (haystack.indexOf(needle) === 0) {
            return 80;
        }
        if (haystack.indexOf(needle) !== -1) {
            return 60;
        }
        initials = haystack.split(/\s+/).map(function (word) {
            return word.charAt(0);
        }).join("");
        if (initials && (initials === needle || initials.indexOf(needle) !== -1)) {
            return 70;
        }
        for (index = 0; index < haystack.length && found < needle.length; index += 1) {
            if (haystack.charAt(index) !== needle.charAt(found)) {
                continue;
            }
            score += previous === index - 1 ? 5 : 2;
            if (index === 0 || haystack.charAt(index - 1) === " ") {
                score += 3;
            }
            previous = index;
            found += 1;
        }
        if (found < needle.length || score < 8) {
            return 0;
        }
        return 15 + score;
    }

    function commandScore(query, command) {
        var tokens = String(query || "").toLowerCase().split(/\s+/).filter(Boolean);
        var fields = [command.title, command.group, command.description].concat(command.keywords);
        var total = 0;
        var index;
        var field;
        var best;
        if (!tokens.length) {
            return 1 + (command.priority || 0) + historyBoost(command.id);
        }
        for (index = 0; index < tokens.length; index += 1) {
            best = 0;
            for (field = 0; field < fields.length; field += 1) {
                best = Math.max(best, scoreText(tokens[index], fields[field]));
            }
            if (!best) {
                return 0;
            }
            total += best;
        }
        return total + (command.priority || 0) + historyBoost(command.id);
    }

    function passesMode(command, filter) {
        var group = String(command.group || "").toLowerCase();
        if (!filter) {
            return true;
        }
        if (filter === "pages") {
            return command.type === "link" || group === "navigation";
        }
        if (filter === "help") {
            return group === "help";
        }
        if (filter === "settings") {
            return group === "settings" || group === "appearance";
        }
        if (filter === "developer") {
            return group === "developer";
        }
        if (filter === "users") {
            return group === "users";
        }
        if (filter === "tags") {
            return group === "tags";
        }
        return true;
    }

    function calculate(expression) {
        var source = String(expression || "").replace(/\s+/g, "");
        var index = 0;

        function peek() {
            return source.charAt(index);
        }

        function parseFactor() {
            var sign = 1;
            var start;
            var value;
            while (peek() === "+" || peek() === "-") {
                if (source.charAt(index) === "-") {
                    sign = -sign;
                }
                index += 1;
            }
            if (peek() === "(") {
                index += 1;
                value = parseExpression();
                if (peek() !== ")") {
                    throw new Error("parenthesis");
                }
                index += 1;
                return sign * value;
            }
            start = index;
            while (/[\d.]/.test(peek())) {
                index += 1;
            }
            if (start === index) {
                throw new Error("number");
            }
            return sign * Number(source.slice(start, index));
        }

        function parseTerm() {
            var value = parseFactor();
            var operator;
            var right;
            while (peek() === "*" || peek() === "/") {
                operator = source.charAt(index);
                index += 1;
                right = parseFactor();
                if (operator === "/" && right === 0) {
                    throw new Error("divide");
                }
                value = operator === "*" ? value * right : value / right;
            }
            return value;
        }

        function parseExpression() {
            var value = parseTerm();
            var operator;
            while (peek() === "+" || peek() === "-") {
                operator = source.charAt(index);
                index += 1;
                value = operator === "+" ? value + parseTerm() : value - parseTerm();
            }
            return value;
        }

        if (!source || !/^[\d+\-*/().]+$/.test(source)) {
            return null;
        }
        try {
            var result = parseExpression();
            if (index !== source.length || typeof result !== "number" || !isFinite(result)) {
                return null;
            }
            return result;
        } catch (error) {
            return null;
        }
    }

    function childCommands(parent) {
        return (parent.children || []).map(function (child, index) {
            var input = $.extend({}, child);
            if (!input.id) {
                input.id = parent.id + "/" + index;
            }
            input.group = input.group || parent.title;
            return normalize(input, "child");
        });
    }

    function isNavigableUrl(href) {
        var parsed;
        var protocol;
        try {
            parsed = new URL(href, window.location.href);
        } catch (error) {
            return false;
        }
        protocol = parsed.protocol;
        if (protocol === "http:" || protocol === "https:" || protocol === "mailto:") {
            return true;
        }
        return protocol === "file:" && window.location.protocol === "file:";
    }

    function discover() {
        Object.keys(state.commands).forEach(function (id) {
            var source = state.commands[id].source;
            if (source === "scan" || source === "html") {
                delete state.commands[id];
            }
        });
        if (state.options.scanLinks) {
            $("a[href]").each(function () {
                var element = this;
                var href;
                var title;
                var command;
                if ($(element).closest(".jcommand").length || $(element).is("[data-jcommand]")) {
                    return;
                }
                href = $(element).attr("href");
                title = $.trim($(element).text());
                if (!href || !title || !isNavigableUrl(href)) {
                    return;
                }
                command = normalize({
                    id: "link:" + href + ":" + title,
                    title: title,
                    group: "Navigation",
                    type: "link",
                    url: href
                }, "scan");
                state.commands[command.id] = command;
            });
        }
        $("[data-jcommand]").each(function (index) {
            var element = this;
            var $element = $(element);
            var title;
            var command;
            if ($element.closest(".jcommand").length) {
                return;
            }
            title = $element.attr("data-jcommand");
            if (!title) {
                return;
            }
            command = normalize({
                id: $element.attr("data-jcommand-id") || ("html:" + index + ":" + title),
                title: title,
                group: $element.attr("data-jcommand-group") || "",
                keywords: $element.attr("data-jcommand-keywords") || "",
                shortcut: $element.attr("data-jcommand-shortcut") || "",
                icon: $element.attr("data-jcommand-icon") || "",
                url: element.nodeName === "A" ? ($element.attr("href") || "") : "",
                type: element.nodeName === "A" && $element.attr("href") ? "link" : "click",
                element: element
            }, "html");
            state.commands[command.id] = command;
        });
    }

    function copyText(text) {
        var area;
        var copied;
        if (navigator.clipboard && window.isSecureContext && navigator.clipboard.writeText) {
            return navigator.clipboard.writeText(text);
        }
        area = document.createElement("textarea");
        area.value = text;
        area.setAttribute("readonly", "readonly");
        document.body.appendChild(area);
        area.select();
        copied = document.execCommand("copy");
        document.body.removeChild(area);
        return copied ? $.Deferred().resolve().promise() : $.Deferred().reject(new Error("Clipboard is unavailable")).promise();
    }

    function finish(command, args, value) {
        remember(command);
        $(document).trigger("jcommand:execute", [published(command), args]);
        $(document).trigger("jcommand:success", [published(command), value]);
        close();
    }

    function fail(command, error) {
        $(document).trigger("jcommand:error", [published(command), error]);
    }

    function run(command, args) {
        var before = $.Event("jcommand:beforeexecute");
        var result;
        $(document).trigger(before, [published(command), args || {}]);
        if (before.isDefaultPrevented()) {
            return;
        }
        args = args || {};
        try {
            if (command.type === "link") {
                window.location.assign(command.url);
                finish(command, args, command.url);
                return;
            }
            if (command.type === "click") {
                $(command.element).trigger("click");
                finish(command, args, null);
                return;
            }
            if (command.type === "toggle") {
                if (typeof command.action === "function") {
                    command.action(args);
                } else {
                    $(command.target || "body").toggleClass(command.className || "jcommand-on");
                }
                finish(command, args, null);
                return;
            }
            if (command.type === "ajax") {
                $.ajax({
                    url: command.url,
                    method: command.method || "GET",
                    data: command.data || args
                }).done(function (data) {
                    finish(command, args, data);
                }).fail(function (xhr) {
                    fail(command, xhr);
                });
                return;
            }
            if (command.type === "event") {
                $(document).trigger(command.event, [args]);
                finish(command, args, null);
                return;
            }
            if (command.type === "clipboard") {
                result = typeof command.text === "function" ? command.text(args) : command.text;
                copyText(String(result || "")).then(function () {
                    finish(command, args, result);
                }, function (error) {
                    fail(command, error);
                });
                return;
            }
            if (typeof command.action === "function") {
                result = command.action(args);
                if (result && typeof result.then === "function") {
                    result.then(function (value) {
                        finish(command, args, value);
                    }, function (error) {
                        fail(command, error);
                    });
                    return;
                }
                finish(command, args, result);
                return;
            }
            finish(command, args, null);
        } catch (error) {
            fail(command, error);
        }
    }

    function currentSource() {
        if (state.stack.length) {
            return childCommands(state.stack[state.stack.length - 1]);
        }
        return Object.keys(state.commands).map(function (id) {
            return state.commands[id];
        });
    }

    function matchedCommands() {
        var raw = state.query;
        var prefix = raw.charAt(0);
        var modes = {
            ">": "",
            "/": "pages",
            "?": "help",
            ":": "settings",
            "!": "developer",
            "@": "users",
            "#": "tags"
        };
        var filter = null;
        var query = $.trim(raw);
        var ranked = [];
        if (Object.prototype.hasOwnProperty.call(modes, prefix)) {
            filter = modes[prefix];
            query = $.trim(raw.slice(1));
        }
        currentSource().forEach(function (command) {
            var score;
            if (!isVisible(command) || !passesMode(command, filter)) {
                return;
            }
            score = commandScore(query, command);
            if (score) {
                ranked.push({ command: command, score: score });
            }
        });
        ranked.sort(function (left, right) {
            return right.score - left.score || left.command.title.localeCompare(right.command.title);
        });
        return ranked.map(function (row) {
            return row.command;
        });
    }

    function crumb() {
        var names = ["Commands"];
        state.stack.forEach(function (command) {
            names.push(command.title);
        });
        if (state.form) {
            names.push(state.form.title);
        }
        return names.join(" / ");
    }

    function renderList(commands) {
        var list = state.list.empty();
        var groups = [];
        var grouped = {};
        var enabledIndex = 0;
        state.results = commands;
        if (state.active >= commands.length) {
            state.active = 0;
        }
        if (commands.length && !isEnabled(commands[state.active])) {
            while (enabledIndex < commands.length && !isEnabled(commands[enabledIndex])) {
                enabledIndex += 1;
            }
            if (enabledIndex < commands.length) {
                state.active = enabledIndex;
            }
        }
        commands.forEach(function (command, index) {
            var group = command.group || "Commands";
            if (!grouped[group]) {
                grouped[group] = [];
                groups.push(group);
            }
            grouped[group].push({ command: command, index: index });
        });
        if (!commands.length) {
            list.append($("<div>", { "class": "jcommand-empty", text: "No commands" }));
        }
        groups.forEach(function (group) {
            list.append($("<div>", { "class": "jcommand-group", text: group }));
            grouped[group].forEach(function (row) {
                var enabled = isEnabled(row.command);
                var option = $("<div>", {
                    "class": "jcommand-option",
                    id: "jcommand-option-" + row.index,
                    role: "option",
                    tabindex: "-1",
                    "aria-disabled": enabled ? "false" : "true",
                    "aria-selected": row.index === state.active ? "true" : "false"
                });
                if (!enabled) {
                    option.addClass("jcommand-disabled");
                }
                if (row.index === state.active) {
                    option.addClass("jcommand-active");
                }
                option.attr("data-index", row.index);
                if (row.command.icon) {
                    option.append($("<span>", { "class": "jcommand-icon", "aria-hidden": "true", text: row.command.icon }));
                }
                option.append($("<span>", { "class": "jcommand-title", text: row.command.title }));
                if (row.command.description) {
                    option.append($("<span>", { "class": "jcommand-description", text: row.command.description }));
                }
                if (row.command.shortcut) {
                    option.append($("<kbd>", { text: formatShortcut(row.command.shortcut) }));
                }
                list.append(option);
            });
        });
        state.footer.text((state.stack.length ? "Backspace to return · Enter to select" : "↑ ↓ Navigate · ↵ Execute") + " · " + commands.length + (commands.length === 1 ? " command" : " commands"));
        state.live.text(commands.length + (commands.length === 1 ? " command" : " commands"));
        state.input.attr("aria-activedescendant", commands.length ? "jcommand-option-" + state.active : "");
        state.crumb.text(crumb());
        state.crumb.toggle(state.stack.length > 0 || !!state.form);
    }

    function paintActive() {
        state.list.find(".jcommand-option").each(function () {
            var index = Number($(this).attr("data-index"));
            var selected = index === state.active;
            $(this).toggleClass("jcommand-active", selected);
            $(this).attr("aria-selected", selected ? "true" : "false");
        });
        state.input.attr("aria-activedescendant", state.results.length ? "jcommand-option-" + state.active : "");
    }

    function renderForm() {
        var command = state.form;
        var form = $("<form>", { "class": "jcommand-form" });
        state.list.empty();
        state.results = [];
        (command.arguments || []).forEach(function (spec) {
            var label = $("<label>");
            var field;
            label.append($("<span>", { text: spec.label || spec.name || "Value" }));
            if (spec.type === "select") {
                field = $("<select>", { name: spec.name, required: !!spec.required });
                field.append($("<option>", { value: "", text: "Select" }));
                (spec.options || []).forEach(function (option) {
                    var value = typeof option === "string" ? option : option.value;
                    var text = typeof option === "string" ? option : (option.label || option.value);
                    field.append($("<option>", { value: value, text: text }));
                });
            } else if (spec.type === "checkbox" || spec.type === "confirmation") {
                field = $("<input>", { type: "checkbox", name: spec.name, required: spec.type === "confirmation" || !!spec.required });
            } else {
                field = $("<input>", {
                    type: spec.type === "colour" ? "color" : (spec.type || "text"),
                    name: spec.name,
                    required: !!spec.required,
                    autocomplete: spec.type === "password" ? "off" : null
                });
            }
            label.append(field);
            form.append(label);
        });
        form.append($("<div>", { "class": "jcommand-actions" })
            .append($("<button>", { type: "button", "class": "jcommand-back", text: "Back" }))
            .append($("<button>", { type: "submit", text: command.title || "Continue" })));
        state.list.append(form);
        state.crumb.text(crumb());
        state.crumb.show();
        state.footer.text("Back to return · Enter to submit");
        form.find("input, select").first().trigger("focus");
    }

    function renderConfirm() {
        var command = state.confirm;
        var box = $("<div>", { "class": "jcommand-confirm" });
        state.list.empty();
        state.results = [];
        box.append($("<p>", { text: typeof command.confirm === "string" ? command.confirm : "Run " + command.title + "?" }));
        box.append($("<div>", { "class": "jcommand-actions" })
            .append($("<button>", { type: "button", "class": "jcommand-back", text: "Cancel" }))
            .append($("<button>", { type: "button", "class": "jcommand-do-confirm", text: "Confirm" })));
        state.list.append(box);
        state.footer.text("Enter to confirm · Esc to close");
        box.find(".jcommand-do-confirm").trigger("focus");
    }

    function showCommands() {
        var commands = matchedCommands();
        state.form = null;
        state.confirm = null;
        renderList(commands);
        $(document).trigger("jcommand:search", [state.query]);
    }

    function showProvider(provider, query) {
        var requestId = state.requestId + 1;
        state.requestId = requestId;
        state.form = null;
        state.confirm = null;
        renderList([normalize({
            id: "jcommand-searching",
            title: "Searching…",
            group: provider.name || "Search",
            disabled: true
        }, "status")]);
        Promise.resolve(provider.search(query)).then(function (items) {
            var commands;
            if (!state || requestId !== state.requestId) {
                return;
            }
            commands = (items || []).map(function (item, index) {
                var input = $.extend({
                    id: provider.prefix + ":" + index + ":" + (item.title || index),
                    group: provider.name || "Search"
                }, item);
                return normalize(input, "provider");
            });
            renderList(commands);
        }, function (error) {
            if (!state || requestId !== state.requestId) {
                return;
            }
            renderList([]);
            $(document).trigger("jcommand:error", [{ id: "", title: provider.name || "Search" }, error]);
        });
    }

    function schedule() {
        var prefix = state.query.charAt(0);
        var provider = state.providers[prefix];
        var value;
        window.clearTimeout(state.timer);
        if (provider) {
            state.timer = window.setTimeout(function () {
                showProvider(provider, $.trim(state.query.slice(1)));
            }, provider.debounce == null ? 200 : provider.debounce);
            return;
        }
        if (prefix === "=") {
            value = calculate(state.query.slice(1));
            state.form = null;
            state.confirm = null;
            renderList(value === null ? [] : [normalize({
                id: "calculator",
                title: String(value),
                description: $.trim(state.query.slice(1)),
                group: "Calculator",
                type: "clipboard",
                text: String(value)
            }, "calc")]);
            $(document).trigger("jcommand:search", [state.query]);
            return;
        }
        showCommands();
    }

    function move(delta) {
        var next = state.active;
        var guard = 0;
        if (!state.results.length) {
            return;
        }
        do {
            next = (next + delta + state.results.length) % state.results.length;
            guard += 1;
        } while (!isEnabled(state.results[next]) && guard <= state.results.length);
        state.active = next;
        paintActive();
        var active = state.list.find(".jcommand-active").get(0);
        if (active && active.scrollIntoView) {
            active.scrollIntoView({ block: "nearest" });
        }
    }

    function choose(command) {
        if (!command || !isEnabled(command)) {
            return;
        }
        $(document).trigger("jcommand:select", [published(command)]);
        if (command.type === "submenu" || (command.children && command.children.length)) {
            state.stack.push(command);
            state.query = "";
            state.input.val("");
            state.active = 0;
            showCommands();
            state.input.trigger("focus");
            return;
        }
        if (command.arguments && command.arguments.length) {
            state.form = command;
            renderForm();
            return;
        }
        if (command.confirm) {
            state.confirm = command;
            state.pendingArgs = {};
            renderConfirm();
            return;
        }
        run(command, {});
    }

    function chooseActive() {
        choose(state.results[state.active]);
    }

    function goBack() {
        if (state.confirm) {
            state.confirm = null;
            state.pendingArgs = null;
            if (state.form) {
                renderForm();
            } else {
                showCommands();
            }
            state.input.trigger("focus");
            return;
        }
        if (state.form) {
            state.form = null;
            showCommands();
            state.input.trigger("focus");
            return;
        }
        if (state.stack.length) {
            state.stack.pop();
            state.query = "";
            state.input.val("");
            state.active = 0;
            showCommands();
        }
    }

    function readArguments(form, specs) {
        var args = {};
        (specs || []).forEach(function (spec) {
            var field = form.elements[spec.name];
            if (!field) {
                return;
            }
            if (spec.type === "checkbox" || spec.type === "confirmation") {
                args[spec.name] = !!field.checked;
            } else if (spec.type === "number") {
                args[spec.name] = field.value === "" ? null : Number(field.value);
            } else {
                args[spec.name] = field.value;
            }
        });
        return args;
    }

    function onPaletteKey(event) {
        if (shortcutMatches(event, state.options.shortcut)) {
            event.preventDefault();
            close();
            return;
        }
        if (event.key === "Escape") {
            event.preventDefault();
            close();
            return;
        }
        if (state.confirm) {
            if (event.key === "Enter") {
                event.preventDefault();
                run(state.confirm, state.pendingArgs || {});
            }
            return;
        }
        if (state.form) {
            return;
        }
        if (event.key === "ArrowDown") {
            event.preventDefault();
            move(1);
            return;
        }
        if (event.key === "ArrowUp") {
            event.preventDefault();
            move(-1);
            return;
        }
        if (event.key === "Enter") {
            event.preventDefault();
            chooseActive();
            return;
        }
        if (event.key === "Backspace" && state.input.get(0) === document.activeElement && state.input.val() === "") {
            if (state.stack.length) {
                event.preventDefault();
                goBack();
            }
        }
    }

    function trapFocus(event) {
        var nodes;
        var first;
        var last;
        if (event.key !== "Tab" || !state || !state.open) {
            return;
        }
        nodes = state.dialog.find("input, button, select, textarea, a[href]").filter(":visible");
        if (!nodes.length) {
            return;
        }
        first = nodes.get(0);
        last = nodes.get(nodes.length - 1);
        if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first.focus();
        }
    }

    function onDocumentKey(event) {
        var id;
        if (!state || event.repeat) {
            return;
        }
        if (state.open) {
            onPaletteKey(event);
            trapFocus(event);
            return;
        }
        if (shortcutMatches(event, state.options.shortcut)) {
            event.preventDefault();
            open();
            return;
        }
        if (isEditable(event.target)) {
            return;
        }
        for (id in state.commands) {
            if (Object.prototype.hasOwnProperty.call(state.commands, id) && shortcutMatches(event, state.commands[id].shortcut) && isVisible(state.commands[id]) && isEnabled(state.commands[id])) {
                event.preventDefault();
                choose(state.commands[id]);
                return;
            }
        }
    }

    function applyTheme() {
        state.root.attr("data-theme", state.options.theme || "auto");
    }

    function open() {
        if (!state || state.open) {
            return;
        }
        state.open = true;
        discover();
        state.stack = [];
        state.form = null;
        state.confirm = null;
        state.query = "";
        state.active = 0;
        state.previousFocus = document.activeElement;
        state.root.removeAttr("hidden").removeAttr("aria-hidden");
        state.input.val("");
        showCommands();
        state.input.trigger("focus");
        $(document).trigger("jcommand:open");
    }

    function close() {
        if (!state || !state.open) {
            return;
        }
        state.open = false;
        state.root.attr("hidden", "hidden").attr("aria-hidden", "true");
        if (state.previousFocus && state.previousFocus.focus) {
            state.previousFocus.focus();
        }
        $(document).trigger("jcommand:close");
    }

    function toggle() {
        if (state && state.open) {
            close();
        } else {
            open();
        }
    }

    function register(input) {
        var command;
        if (!state) {
            pending.push(["register", input]);
            return api;
        }
        command = normalize(input, input && input.source ? input.source : "api");
        state.commands[command.id] = command;
        $(document).trigger("jcommand:register", [published(command)]);
        return api;
    }

    function build() {
        var root = $("<div>", { "class": "jcommand", hidden: "hidden", "aria-hidden": "true" });
        var dialog = $("<div>", {
            "class": "jcommand-dialog",
            role: "dialog",
            "aria-modal": "true",
            "aria-label": "Command palette"
        });
        var input = $("<input>", {
            "class": "jcommand-input",
            type: "text",
            role: "combobox",
            "aria-expanded": "true",
            "aria-controls": "jcommand-list",
            "aria-autocomplete": "list",
            autocomplete: "off",
            spellcheck: "false",
            placeholder: state.options.placeholder || "Search commands..."
        });
        root.append($("<div>", { "class": "jcommand-overlay" }));
        dialog.append($("<div>", { "class": "jcommand-crumb", hidden: "hidden" }));
        dialog.append(input);
        dialog.append($("<div>", { "class": "jcommand-list", id: "jcommand-list", role: "listbox" }));
        dialog.append($("<div>", { "class": "jcommand-footer" }));
        dialog.append($("<div>", { "class": "jcommand-live", "aria-live": "polite" }));
        root.append(dialog);
        $("body").append(root);
        state.root = root;
        state.dialog = dialog;
        state.input = input;
        state.list = root.find(".jcommand-list");
        state.footer = root.find(".jcommand-footer");
        state.crumb = root.find(".jcommand-crumb");
        state.live = root.find(".jcommand-live");
        root.on("mousedown", ".jcommand-overlay", function (event) {
            event.preventDefault();
            close();
        });
        input.on("input", function () {
            state.query = input.val();
            state.active = 0;
            state.form = null;
            state.confirm = null;
            schedule();
        });
        root.on("mousemove", ".jcommand-option", function () {
            var index = Number($(this).attr("data-index"));
            if (index !== state.active && isEnabled(state.results[index])) {
                state.active = index;
                paintActive();
            }
        });
        root.on("click", ".jcommand-option", function () {
            choose(state.results[Number($(this).attr("data-index"))]);
        });
        root.on("click", ".jcommand-back", function () {
            goBack();
        });
        root.on("click", ".jcommand-do-confirm", function () {
            if (state.confirm) {
                run(state.confirm, state.pendingArgs || {});
            }
        });
        root.on("submit", ".jcommand-form", function (event) {
            var form = this;
            var command = state.form;
            var args;
            event.preventDefault();
            if (!command) {
                return;
            }
            args = readArguments(form, command.arguments);
            if (command.confirm) {
                state.confirm = command;
                state.pendingArgs = args;
                renderConfirm();
                return;
            }
            run(command, args);
        });
        $(document).on("keydown.jcommand", onDocumentKey);
        applyTheme();
    }

    function init(options) {
        state = {
            options: $.extend({
                shortcut: "mod+k",
                theme: "auto",
                scanLinks: true,
                placeholder: "Search commands...",
                commands: []
            }, options || {}),
            commands: {},
            providers: {},
            stack: [],
            results: [],
            query: "",
            active: 0,
            open: false,
            requestId: 0,
            timer: 0,
            form: null,
            confirm: null,
            pendingArgs: null,
            previousFocus: null
        };
        build();
        (state.options.commands || []).forEach(register);
        pending.splice(0).forEach(function (item) {
            if (item[0] === "register") {
                register(item[1]);
            } else if (item[0] === "provider") {
                api.provider(item[1]);
            }
        });
        if (document.readyState === "loading") {
            $(discover);
        } else {
            discover();
        }
    }

    function api(options) {
        if (state) {
            $.extend(state.options, options || {});
            (options && options.commands || []).forEach(register);
            applyTheme();
            discover();
            return api;
        }
        init(options || {});
        return api;
    }

    api.open = function () {
        open();
        return api;
    };
    api.close = function () {
        close();
        return api;
    };
    api.toggle = function () {
        toggle();
        return api;
    };
    api.register = register;
    api.unregister = function (id) {
        var command;
        if (!state || !state.commands[id]) {
            return api;
        }
        command = state.commands[id];
        delete state.commands[id];
        $(document).trigger("jcommand:unregister", [published(command)]);
        return api;
    };
    api.update = function (id, changes) {
        if (!state || !state.commands[id]) {
            return api;
        }
        state.commands[id] = normalize($.extend({}, state.commands[id], changes || {}, { id: id }), state.commands[id].source);
        return api;
    };
    api.enable = function (id) {
        if (state && state.commands[id]) {
            state.commands[id].disabled = false;
        }
        return api;
    };
    api.disable = function (id) {
        if (state && state.commands[id]) {
            state.commands[id].disabled = true;
        }
        return api;
    };
    api.execute = function (id, args) {
        if (state && state.commands[id]) {
            run(state.commands[id], args || {});
        }
        return api;
    };
    api.search = function (query) {
        var previousQuery;
        var previousStack;
        var matches;
        if (!state) {
            return [];
        }
        previousQuery = state.query;
        previousStack = state.stack;
        state.query = query || "";
        state.stack = [];
        matches = matchedCommands().map(published);
        state.query = previousQuery;
        state.stack = previousStack;
        return matches;
    };
    api.commands = function () {
        if (!state) {
            return [];
        }
        return Object.keys(state.commands).map(function (id) {
            return published(state.commands[id]);
        });
    };
    api.provider = function (provider) {
        if (!state) {
            pending.push(["provider", provider]);
            return api;
        }
        if (provider && provider.prefix && typeof provider.search === "function") {
            state.providers[provider.prefix] = provider;
        }
        return api;
    };
    api.refresh = function () {
        if (state) {
            discover();
        }
        return api;
    };
    api.history = function () {
        return Object.keys(loadHistory()).map(function (id) {
            var row = loadHistory()[id];
            return { id: id, title: row.title, count: row.count, last: row.last };
        }).sort(function (left, right) {
            return right.last - left.last;
        });
    };
    api.clearHistory = function () {
        try {
            window.localStorage.removeItem(HISTORY_KEY);
        } catch (error) {
            return api;
        }
        return api;
    };
    api.destroy = function () {
        if (!state) {
            return api;
        }
        $(document).off("keydown.jcommand");
        state.root.remove();
        state = null;
        $(document).trigger("jcommand:destroy");
        return api;
    };

    $.jcommand = api;
}(jQuery));
