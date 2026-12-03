$(function () {           // shorthand for $(document).ready()
    const $status = $("#status");
    const $results = $("#results");
    const $details = $("#details");
    const $loadMore = $("#load-more");

// function isFavorite(id) { return false; } // REMOVE LATER -- this was for testing purposes


if (typeof API_BASE === "undefined") {
    $status.text("Config missing, meaning js/config.js not found."); // this is a fatal error, so we don't continue
}
const BASE = API_BASE;

const FIELDS = "Name,Icon,LevelEquip";
const PAGE_SIZE = 16;

// state that changes while the page is used
let nextCursor = null;    // cursor for the next page of results, null when there are no more
let shownCount = 0;       // how many cards are currently on screen
let currentDetailsId = null;  // the card that was clicked last

// localStorage key for the favorites list
const FAV_KEY = "xiv-favorites";

// reads the saved list, or an empty list if nothing is saved yet
function getFavorites() {
    try { return JSON.parse(localStorage.getItem(FAV_KEY)) || []; }
    catch { return []; }
}

function saveFavorites(list) {
    try { localStorage.setItem(FAV_KEY, JSON.stringify(list)); }
    catch { /* storage blocked, e.g. private mode */ }
}

function isFavorite(id) {
    return getFavorites().some(f => String(f.id) === String(id));
}

// shows the little Bootstrap popup in the corner
function showToast(message) {
    $("#toast .toast-body").text(message);
    bootstrap.Toast.getOrCreateInstance($("#toast")[0]).show();   // Bootstrap wants the plain element, hence [0]
}

// rebuilds the list inside the Favorites panel and updates the counter badge
function renderFavorites() {
    const favs = getFavorites();
    $("#fav-count").text(favs.length);

    const $list = $("#fav-list").empty();
    if (favs.length === 0) {
        $list.append($("<li>", { class: "list-group-item text-body-secondary", text: "No favorites yet." }));
        return;
    }
    favs.forEach(f => {
        $list.append(
            $("<li>", { class: "list-group-item list-group-item-action d-flex align-items-center gap-2 fav-item", "data-id": f.id }).append(
                $("<img>", { src: iconUrl({ path: f.iconPath }), width: 32, height: 32, alt: "" }),
                $("<span>", { text: f.name })
            )
        );
    });
}

// returns a URL string for the first page of search results
function buildSearchUrl(term) {
    const params = new URLSearchParams({
        sheets: "Item",
        query: `Name~"${term}"`,
        fields: FIELDS,
        limit: PAGE_SIZE
    });
    return `${BASE}/search?${params}`;
}

// returns a URL string for the next page (the cursor remembers the search, so no query needed)
function buildNextPageUrl(cursor) {
    const params = new URLSearchParams({
        cursor: cursor,
        fields: FIELDS,
        limit: PAGE_SIZE
    });
    return `${BASE}/search?${params}`;
}

// returns a URL string for the icon image
function iconUrl(icon) {
    return `${BASE}/asset?path=${icon.path}&format=png`;
}

// building a card - jQuery's $() is a lot more concise than document.createElement()
function createCard(result) {
    const f = result.fields;
    const isFav = isFavorite(result.row_id);

    return $("<div>", { class: "col" }).append(
        $("<div>", { class: "card item-card h-100", "data-id": result.row_id, "data-icon": f.Icon.path }).append(
            $("<div>", { class: "card-body d-flex align-items-center gap-3" }).append(
                $("<img>", { src: iconUrl(f.Icon), alt: f.Name, width: 48, height: 48 }),
                $("<div>", { class: "flex-grow-1" }).append(
                    $("<h3>", { class: "h6 mb-1", text: f.Name }),
                    $("<span>", { class: "badge text-bg-secondary", text: "Lv " + f.LevelEquip })
                ),
                $("<button>", {
                    class: "btn btn-sm fav-btn " + (isFav ? "btn-warning" : "btn-outline-warning"),
                    text: isFav ? "★" : "☆",
                    "aria-label": "Toggle favorite"
                })
            )
        )
    );
}
// adds one page of results to the screen and remembers where the next page starts
function showPage(data) {
    data.results.forEach((result, i) => {
        createCard(result)
            .hide()
            .appendTo($results)
            .delay(i * 40)      // staggering the cards
            .fadeIn(200);
    });
    shownCount += data.results.length;
    nextCursor = data.next || null;   // the API only sends "next" when more results exist
    $loadMore.prop("hidden", !nextCursor);
    updateStatus();
}

// the API doesn't give a total count, so we say whether more are available instead - jQuery's version
function updateStatus() {
    if (shownCount === 0) {
        $status.text("No items found.");
    } else if (nextCursor) {
        $status.text(`Showing ${shownCount} items, more available.`);
    } else {
        $status.text(`Found ${shownCount} items.`);
    }
}

// event listener for the search form - jQuery's version
$("#search-form").on("submit", async function (e) {
    e.preventDefault();
    const term = $("#search-input").val().trim();

    // reset everything from the previous search
    $results.empty();
    $details.html('<p class="text-body-secondary m-0">Click an item to see its details.</p>');
    shownCount = 0;
    currentDetailsId = null;
    nextCursor = null;
    $loadMore.prop("hidden", true);
    $status.text("Loading…");

    try {
        const data = await $.getJSON(buildSearchUrl(term));
        showPage(data);
    } catch (xhr) {
        $status.text("Error occurred while fetching data: HTTP " + xhr.status);
    }
});

// event listener for the "Load more" button - jQuery's version
$loadMore.on("click", async function () {
    $loadMore.prop("disabled", true).text("Loading…");

    try {
        const data = await $.getJSON(buildNextPageUrl(nextCursor));
        showPage(data);
    } catch (xhr) {
        $status.text("Could not load more items: HTTP " + xhr.status);
    } finally {
        $loadMore.prop("disabled", false).text("Load more");
    }
});

// event listener for clicking a card - jQuery's version
$results.on("click", ".item-card", function () {
    const $card = $(this);
    if ($card.hasClass("selected")) return;
    $results.find(".item-card.selected").removeClass("selected");
    $card.addClass("selected");
    loadDetails(String($card.data("id")));
});

// star button on a card: add/remove favorite
$results.on("click", ".fav-btn", function (e) {
    e.stopPropagation();   // stops this click from also opening the card's details

    const $card = $(this).closest(".item-card");
    const id = $card.data("id");
    let favs = getFavorites();

    if (isFavorite(id)) {
        favs = favs.filter(f => String(f.id) !== String(id));
        showToast("Removed from favorites");
    } else {
        favs.push({
            id: id,
            name: $card.find("h3").text(),
            iconPath: $card.data("icon")
        });
        showToast("Added to favorites");
    }

    saveFavorites(favs);
    $(this)
        .toggleClass("btn-warning btn-outline-warning")   // swaps between filled and outlined
        .text(isFavorite(id) ? "★" : "☆");
    renderFavorites();
});

// clicking an item in the Favorites panel opens its details
$("#fav-list").on("click", ".fav-item", function () {
    const id = String($(this).data("id"));

    // highlight the matching card too, if it's in the current results
    $results.find(".item-card").removeClass("selected")
        .filter(`[data-id="${id}"]`).addClass("selected");

    loadDetails(id);
    bootstrap.Offcanvas.getOrCreateInstance($("#favorites")[0]).hide();
});

// loads one item's full info into the details panel - jQuery's version
async function loadDetails(id) {
    currentDetailsId = id;
    $details.html('<div class="spinner-border spinner-border-sm text-warning"></div> Loading…');

    try {
        const data = await $.getJSON(`${BASE}/sheet/Item/${id}?fields=Name,Description,Icon,LevelEquip,ItemUICategory.Name`);
        if (id !== currentDetailsId) return;    // a newer click won, ignore this older response
        const item = data.fields;

        $details.hide().empty().append(
            $("<img>", { src: iconUrl(item.Icon), alt: item.Name, width: 64, height: 64 }),
            $("<h2>", { class: "h4 mt-2", text: item.Name }),
            $("<p>", { class: "mb-1 text-body-secondary", text: "Category: " + item.ItemUICategory.fields.Name }),
            $("<p>", { class: "mb-1 text-body-secondary", text: "Equip Level: " + item.LevelEquip }),
            $("<p>", { class: "description border-top pt-3 mt-3", text: item.Description || "No description." })
        ).slideDown(250);
    } catch (xhr) {
        $details.text("Could not load details: HTTP " + xhr.status);
    }
}
    renderFavorites();   // fill the panel + counter with whatever was saved last time
});