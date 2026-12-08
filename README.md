<p align="center">
    <a href="https://github.com/lupaxa-web-toolbox">
        <img src="https://raw.githubusercontent.com/the-lupaxa-project/brand-assets/master/logos/organisations/web-toolbox/readme-logo.png" alt="Web Toolbox" />
    </a>
</p>

<h1 align="center">jCommand</h1>

Every action. One shortcut.

jCommand is a command palette for jQuery sites. Press Ctrl+K or Cmd+K, then search for a page, a setting, or an action. It can read the links already on the page, and other code can register more commands later.

## How to Use

Include jQuery, the stylesheet, and `js/jcommand.js`.

```html
<link rel="stylesheet" href="css/jcommand.css">

<script src="jquery.js"></script>
<script src="js/jcommand.js"></script>
<script>
  $.jcommand({
    shortcut: "mod+k",
    theme: "auto",
    scanLinks: true
  });
</script>
```

`mod` is Cmd on macOS and Ctrl on Windows and Linux. `scanLinks` turns each named link into a Navigation command. The same call is in `examples/basic.html`. Nested commands, argument forms, and a search provider are in `examples/advanced.html`.

## Register Commands

Pass commands at startup, or add them later. A later call is how another jQuery plugin can add its own commands without depending on this one.

```javascript
$.jcommand({
  commands: [
    {
      id: "home",
      title: "Go to homepage",
      group: "Navigation",
      icon: "🏠",
      url: "/"
    },
    {
      id: "print",
      title: "Print this page",
      group: "Actions",
      keywords: ["printer", "paper", "pdf"],
      action: function () { window.print(); }
    }
  ]
});

$.jcommand.register({
  id: "refresh",
  title: "Refresh page",
  shortcut: "mod+shift+r",
  action: function () { location.reload(); }
});
```

## HTML Commands

An existing link or button can name its own command. Choosing it follows the link or clicks the control.

```html
<a href="/settings"
   data-jcommand="Open settings"
   data-jcommand-group="Navigation"
   data-jcommand-keywords="preferences configuration">
    Settings
</a>

<button type="button" id="export"
        data-jcommand="Export data"
        data-jcommand-group="Actions">
    Export
</button>
```

`$.jcommand.refresh()` reads these attributes again after the page changes.

## Search

Matching is local. It ranks exact text, prefixes, subsequences, initials, keywords, a `priority` number, and commands you have used recently. Argument values are never stored. A command with a password argument is left out of history entirely.

| Typed    | Matches            |
| -------- | ------------------ |
| `sett`   | Open settings      |
| `os`     | Open settings      |
| `drk`    | Toggle dark mode   |
| `prefs`  | Open settings      |
| `csv`    | Export data        |
| `usr mng`| User management    |

## Command Types

Set `type` when the command should not be inferred from its fields.

| Type        | Behaviour                                      |
| ----------- | ---------------------------------------------- |
| `link`      | Navigate to `url`.                             |
| `action`    | Call `action`.                                 |
| `click`     | Click the element the command was found on.    |
| `toggle`    | Call `action`, or toggle a class on `target`.  |
| `submenu`   | Open `children` in the same palette.           |
| `input`     | Ask for `arguments`, then call `action`.       |
| `ajax`      | Send `url` with `method` and the form values.  |
| `event`     | Trigger a jQuery event named by `event`.       |
| `clipboard` | Copy `text`.                                   |
| `search`    | Show results from a search provider.           |

## Nested Commands

```javascript
$.jcommand.register({
  id: "theme",
  title: "Change theme",
  children: [
    { title: "Light mode", action: function () { setTheme("light"); } },
    { title: "Dark mode", action: function () { setTheme("dark"); } },
    { title: "System default", action: function () { setTheme("auto"); } }
  ]
});
```

Backspace in an empty search box returns to the previous list. Escape closes the palette.

## Arguments

```javascript
$.jcommand.register({
  id: "create-user",
  title: "Create user",
  arguments: [
    { name: "username", type: "text", required: true },
    { name: "email", type: "email", required: true },
    { name: "role", type: "select", options: ["member", "moderator", "admin"] }
  ],
  action: function (args) {
    return createUser(args);
  }
});
```

Argument types are `text`, `password`, `number`, `select`, `checkbox`, `date`, `colour`, and `confirmation`. `confirm` asks before a destructive command runs. `when` hides a command, and `enabled` greys it out. Both are only interface hints.

## Search Modes

A prefix switches the list. `=` evaluates arithmetic and copies the result. Any other prefix can be a provider.

| Prefix | Mode                         |
| ------ | ---------------------------- |
| `>`    | Commands                     |
| `@`    | Users                        |
| `#`    | Tags                         |
| `/`    | Pages                        |
| `?`    | Help                         |
| `:`    | Settings                     |
| `!`    | Developer commands           |
| `=`    | Calculator                   |

```javascript
$.jcommand.provider({
  prefix: "@",
  name: "Users",
  debounce: 250,
  search: function (query) {
    return $.getJSON("/api/users", { search: query }).then(function (users) {
      return users.map(function (user) {
        return {
          title: user.username,
          description: user.email,
          url: "/users/" + user.id
        };
      });
    });
  }
});
```

The palette waits for the debounce, shows a searching row, and ignores a reply that arrives after a newer query.

## Public API

| Method                           | Purpose                            |
| -------------------------------- | ---------------------------------- |
| `$.jcommand(options)`            | Initialise the plugin              |
| `$.jcommand.open()`              | Open the palette                   |
| `$.jcommand.close()`             | Close the palette                  |
| `$.jcommand.toggle()`            | Toggle visibility                  |
| `$.jcommand.register(command)`   | Register a command                 |
| `$.jcommand.unregister(id)`      | Remove a command                   |
| `$.jcommand.update(id, options)` | Modify a command                   |
| `$.jcommand.enable(id)`          | Enable a command                   |
| `$.jcommand.disable(id)`         | Disable a command                  |
| `$.jcommand.execute(id, args)`   | Execute a command                  |
| `$.jcommand.search(query)`       | Search registered commands         |
| `$.jcommand.commands()`          | List registered commands           |
| `$.jcommand.provider(options)`   | Register a search provider         |
| `$.jcommand.refresh()`           | Rescan HTML elements               |
| `$.jcommand.history()`           | Retrieve command history           |
| `$.jcommand.clearHistory()`      | Clear command history              |
| `$.jcommand.destroy()`           | Remove the plugin                  |

## Events

```javascript
$(document).on("jcommand:execute", function (event, command) {
  console.log(command.id);
});
```

The events are `jcommand:open`, `jcommand:close`, `jcommand:search`, `jcommand:select`, `jcommand:beforeexecute`, `jcommand:execute`, `jcommand:success`, `jcommand:error`, `jcommand:register`, `jcommand:unregister`, and `jcommand:destroy`.

## Themes

`theme` is `auto`, `light`, `dark`, `terminal`, `minimal`, or `unstyled`. `auto` follows the system appearance. The palette reads these custom properties:

```css
:root {
    --jcommand-width: 600px;
    --jcommand-radius: 12px;
    --jcommand-background: #ffffff;
    --jcommand-text: #222222;
    --jcommand-accent: #3366ff;
    --jcommand-overlay: rgba(0, 0, 0, 0.5);
    --jcommand-z-index: 9999;
}
```

<a href="https://github.com/the-lupaxa-project">
    <img src="https://raw.githubusercontent.com/the-lupaxa-project/brand-assets/master/logos/components/footer-for-child-orgs.svg" alt="The Lupaxa Project Footer" width="100%" />
</a>
