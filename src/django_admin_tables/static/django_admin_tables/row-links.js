/**
 * RowLinksMixin: a click anywhere on a row of the changelist, or of a
 * tabular inline, opens its link — unless it's on something of the row's own
 * to click (a link, a button, a field, a label…) or it ends selecting text.
 * Ctrl/Cmd, Shift or the middle button: in a new tab.
 *
 * The links: the JSON of #django-admin-tables-row-links, the changelist's
 * (by the order of its rows), and of each script.django-admin-tables-row-links,
 * an inline's (by the name of each row's primary key input). Read on each
 * click: an inline refreshed in place (django-admin-inline-controls) brings
 * its own.
 */
(() => {
    const CLASS = "django-admin-tables-row-link";
    // Whatever a click on means something of its own (Unfold's row toggles
    // included).
    const OWN =
        "a, button, input, select, textarea, label, summary, option, " +
        "[role=button], [role=link], [contenteditable], [onclick], " +
        "[x-on\\:click], [\\@click]";

    function read(script) {
        try {
            return JSON.parse(script.textContent).links;
        } catch {
            return null;
        }
    }

    /** A row of the changelist's results: its cells are its fields'. */
    function isResult(row) {
        return [...row.cells].some((cell) =>
            /(^|\s)(field-|action-checkbox)/.test(cell.className),
        );
    }

    function changelistLink(row) {
        const script = document.getElementById("django-admin-tables-row-links");
        const table = row.closest("#result_list");
        if (!script || !table || row.parentElement.parentElement !== table) {
            return null;
        }
        const rows = [...table.tBodies]
            .flatMap((body) => [...body.rows])
            .filter(isResult);
        const index = rows.indexOf(row);
        return index === -1 ? null : (read(script)?.[index] ?? null);
    }

    /** An inline's row: by its primary key's input — in the row, or (in
     * Unfold, a tbody for each form) in its form's group. Not the nested
     * inlines' of a form. */
    function inlineLink(row) {
        if (row.classList.contains("form-nested")) return null;
        const group = row.closest("tbody.form-group");
        const scope = group ?? row;
        const ours = (input) =>
            group
                ? input.closest("tbody.form-group") === group
                : input.closest("tr") === row;
        for (const script of document.querySelectorAll(
            "script.django-admin-tables-row-links",
        )) {
            const links = read(script) ?? {};
            for (const input of scope.querySelectorAll("input[name]")) {
                if (ours(input) && links[input.name]) return links[input.name];
            }
        }
        return null;
    }

    function linkOf(row) {
        return changelistLink(row) ?? inlineLink(row);
    }

    /** The row a click on ``target`` opens, and its link; null: none. */
    function target(event) {
        const node = event.target;
        if (!(node instanceof Element)) return null;
        const row = node.closest("tr");
        if (!row) return null;
        const own = node.closest(OWN);
        if (own && row.contains(own)) return null;
        const url = linkOf(row);
        return url ? { row, url } : null;
    }

    function open(event, newTab) {
        const found = target(event);
        if (!found) return;
        // Text being selected: the click ends it, it isn't for the row.
        if (window.getSelection()?.toString()) return;
        event.preventDefault();
        if (newTab) window.open(found.url, "_blank", "noopener");
        else window.open(found.url, "_self");
    }

    document.addEventListener("click", (event) => {
        if (event.defaultPrevented || event.button !== 0) return;
        open(event, event.ctrlKey || event.metaKey || event.shiftKey);
    });
    document.addEventListener("auxclick", (event) => {
        if (!event.defaultPrevented && event.button === 1) open(event, true);
    });
    // The rows that are links look it, as the pointer reaches them.
    document.addEventListener("mouseover", (event) => {
        const row =
            event.target instanceof Element && event.target.closest("tr");
        if (row && !row.dataset.djangoAdminTablesRowLink) {
            row.dataset.djangoAdminTablesRowLink = linkOf(row) ? "on" : "off";
            row.classList.toggle(
                CLASS,
                row.dataset.djangoAdminTablesRowLink === "on",
            );
        }
    });
})();
