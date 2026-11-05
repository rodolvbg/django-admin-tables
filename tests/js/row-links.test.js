import {
    afterEach,
    beforeAll,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from "vitest";

const SCRIPT =
    "../../src/django_admin_tables/static/django_admin_tables/row-links.js";

// Its listeners are the document's: loaded once.
beforeAll(async () => {
    await import(SCRIPT);
});

let calls;
beforeEach(() => {
    calls = vi.spyOn(window, "open").mockImplementation(() => null);
});
// Where it went, in this tab; and to new tabs.
const here = () =>
    calls.mock.calls.filter((call) => call[1] === "_self").map((c) => [c[0]]);
const tabs = () => calls.mock.calls.filter((call) => call[1] === "_blank");

afterEach(() => {
    document.body.innerHTML = "";
    window.getSelection().removeAllRanges();
    vi.restoreAllMocks();
});

const changelistData = (links) =>
    `<script id="django-admin-tables-row-links" type="application/json">${JSON.stringify({ links })}</script>`;

// Unfold's: a tbody for each result, with an error row and a sections row.
const CHANGELIST = `
    <table id="result_list">
        <thead><tr><th class="column-title">Title</th></tr></thead>
        <tbody>
            <tr><td class="action-checkbox"><input type="checkbox" class="action-select"></td>
                <th class="field-title"><a href="#a">A</a></th>
                <td class="field-album"><span>Winter</span></td>
                <td class="field-featured"><input type="checkbox" name="form-0-featured"></td>
                <td class="field-x"><button type="button">Go</button></td></tr>
        </tbody>
        <tbody>
            <tr><td colspan="3">Errors</td></tr>
            <tr class="data-row"><td x-on:click="rowOpen = !rowOpen">▸</td>
                <td class="nowrap field-title">B</td></tr>
            <tr><td colspan="3"><table><tr><td class="field-inner">Section</td></tr></table></td></tr>
        </tbody>
        <tbody>
            <tr><td class="field-title">C</td></tr>
        </tbody>
    </table>`;

const inlineData = (links) =>
    `<script class="django-admin-tables-row-links" type="application/json">${JSON.stringify({ links })}</script>`;

const INLINE = `
    <div id="image_set-group"><table>
        <tr class="form-row"><td class="original"><input type="hidden" name="image_set-0-id" value="1"><input type="hidden" name="image_set-0-album" value="9"></td>
            <td class="field-title"><input name="image_set-0-title"></td><td class="field-note">Note</td></tr>
        <tr class="form-row"><td class="original"><input type="hidden" name="image_set-1-id" value=""></td>
            <td class="field-title">New</td></tr>
    </table></div>`;

function click(node, init = {}) {
    const event = new MouseEvent("click", {
        bubbles: true,
        cancelable: true,
        button: 0,
        ...init,
    });
    node.dispatchEvent(event);
    return event;
}

const cell = (selector) => document.querySelector(selector);

describe("row-links.js", () => {
    it("a click on a changelist's row opens its link, by the rows' order", () => {
        document.body.innerHTML =
            changelistData(["/a/", "/b/", null]) + CHANGELIST;
        expect(click(cell(".field-album span")).defaultPrevented).toBe(true);
        click(cell(".data-row .field-title"));
        expect(here()).toEqual([["/a/"], ["/b/"]]);
        // A row without one, or not a result: nothing.
        click(cell("tbody:last-child .field-title"));
        click(cell("td[colspan]"));
        click(cell(".field-inner"));
        expect(here()).toHaveLength(2);
    });

    it("not on what's the row's own to click", () => {
        document.body.innerHTML = changelistData(["/a/", "/b/"]) + CHANGELIST;
        for (const selector of [
            ".field-title a",
            ".field-featured input",
            ".field-x button",
            ".action-select",
            "[x-on\\:click]",
        ]) {
            click(cell(selector));
        }
        expect(here()).toHaveLength(0);
    });

    it("in a new tab: Ctrl/Cmd, Shift, the middle button", () => {
        document.body.innerHTML = changelistData(["/a/"]) + CHANGELIST;
        const album = cell(".field-album");
        click(album, { ctrlKey: true });
        click(album, { metaKey: true });
        click(album, { shiftKey: true });
        album.dispatchEvent(
            new MouseEvent("auxclick", { bubbles: true, button: 1 }),
        );
        album.dispatchEvent(
            new MouseEvent("auxclick", { bubbles: true, button: 2 }),
        );
        click(album, { button: 2 });
        expect(tabs()).toHaveLength(4);
        expect(tabs()[0]).toEqual(["/a/", "_blank", "noopener"]);
        expect(here()).toHaveLength(0);
    });

    it("not when already handled, or ending a text selection", () => {
        document.body.innerHTML = changelistData(["/a/"]) + CHANGELIST;
        const album = cell(".field-album");
        album.addEventListener("click", (event) => event.preventDefault(), {
            once: true,
        });
        click(album);
        const range = document.createRange();
        range.selectNodeContents(album);
        window.getSelection().addRange(range);
        click(album);
        expect(here()).toHaveLength(0);
        window.getSelection().removeAllRanges();
        click(album);
        expect(here()).toHaveLength(1);
        // No selection at all (a hidden frame's, in Firefox): opened.
        vi.spyOn(window, "getSelection").mockReturnValueOnce(null);
        click(album);
        expect(here()).toHaveLength(2);
    });

    it("an inline's rows, by their primary key's input", () => {
        document.body.innerHTML =
            inlineData({ "image_set-0-id": "/images/1/" }) + INLINE;
        click(cell(".field-note"));
        click(cell(".original"));
        expect(here()).toEqual([["/images/1/"], ["/images/1/"]]);
        click(cell(".field-title input"));
        click(cell("tr:last-child .field-title")); // Unsaved: none.
        expect(here()).toHaveLength(2);
    });

    it("in Unfold, a form's group: its pk in another of its rows", () => {
        document.body.innerHTML = `${inlineData({
            "images-0-id": "/images/1/",
            "nested-0-id": "/nested/1/",
        })}
            <table>
                <tbody class="form-group original">
                    <tr class="title"><td><input type="hidden" name="images-0-id" value="1">Beach</td></tr>
                    <tr class="form-row"><td class="field-title"><input name="images-0-title"></td><td class="field-note">Note</td></tr>
                    <tr class="form-nested"><td class="pad"><table>
                        <tbody class="form-group original">
                            <tr class="title"><td><input type="hidden" name="nested-0-id" value="1"></td></tr>
                            <tr class="form-row"><td class="nested-note">Nested</td></tr>
                        </tbody>
                    </table></td></tr>
                </tbody>
            </table>`;
        click(cell(".field-note"));
        click(cell(".title td"));
        click(cell(".nested-note"));
        click(cell(".pad")); // Around the nested inline: neither.
        expect(here()).toEqual([
            ["/images/1/"],
            ["/images/1/"],
            ["/nested/1/"],
        ]);
    });

    it("nothing without its data, or with broken data", () => {
        document.body.innerHTML = CHANGELIST + INLINE;
        click(cell(".field-album"));
        click(cell(".field-note"));
        document.body.innerHTML =
            '<script id="django-admin-tables-row-links" type="application/json">{</script>' +
            '<script class="django-admin-tables-row-links" type="application/json">{</script>' +
            CHANGELIST +
            INLINE;
        click(cell(".field-album"));
        click(cell(".field-note"));
        click(document.body);
        document.body.dispatchEvent(new Event("click")); // Not a mouse's.
        document.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        expect(here()).toHaveLength(0);
    });

    it("its rows look like links, as the pointer reaches them", () => {
        document.body.innerHTML = changelistData(["/a/"]) + CHANGELIST;
        const over = (node) =>
            node.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
        over(cell(".field-album"));
        over(cell(".field-album")); // Once.
        over(cell(".data-row .field-title"));
        over(document.body);
        document.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
        const rows = document.querySelectorAll(
            "tr.django-admin-tables-row-link",
        );
        expect(rows).toHaveLength(1);
        expect(cell(".data-row").dataset.djangoAdminTablesRowLink).toBe("off");
    });
});
