/* ==========================================
   CINEMIX
   Main Application Engine
   Version 1.0
========================================== */

"use strict";

const CINEMIX = {

    config: {
        tvmaze: "https://api.tvmaze.com",
        wikidata: "https://www.wikidata.org/w/api.php"
    },

    state: {
        searchOpen: false,
        currentSearch: "",
        currentFilter: "all",
        results: [],
        loading: false
    },

    ratings: JSON.parse(
        localStorage.getItem("cinemix_ratings") || "{}"
    ),

    /* ======================================
       INITIALIZATION
    ====================================== */

    init() {

        console.log("CINEMIX initialized.");

        this.createSearchInterface();
        this.createDetailInterface();
        this.attachEvents();
        this.loadPopularTV();

    },

    /* ======================================
       SEARCH INTERFACE
    ====================================== */

    createSearchInterface() {

        const modal = document.createElement("div");

        modal.id = "cinemixSearch";
        modal.className = "cinemix-modal";

        modal.innerHTML = `
            <div class="search-window">

                <div class="search-header">

                    <div>
                        <span class="section-label">
                            CINEMIX DISCOVERY
                        </span>

                        <h2>Find your next story.</h2>
                    </div>

                    <button id="closeSearch"
                            class="close-button">
                        ✕
                    </button>

                </div>

                <div class="search-controls">

                    <input
                        type="search"
                        id="cinemixSearchInput"
                        placeholder="Search movies and TV shows..."
                        autocomplete="off"
                    >

                    <select id="cinemixFilter">

                        <option value="all">Everything</option>

                        <option value="movie">Movies</option>

                        <option value="tv">TV Shows</option>

                    </select>

                </div>

                <div id="cinemixResults"
                     class="search-results">

                    <p class="search-message">
                        Search for a movie or TV show.
                    </p>

                </div>

            </div>
        `;

        document.body.appendChild(modal);

        document.getElementById("closeSearch")
            .addEventListener("click", () => this.closeSearch());

        document.getElementById("cinemixSearchInput")
            .addEventListener("input", (event) => {

                this.debounceSearch(event.target.value);

            });

        document.getElementById("cinemixFilter")
            .addEventListener("change", (event) => {

                this.state.currentFilter = event.target.value;

                if (this.state.currentSearch.length >= 2) {
                    this.search(this.state.currentSearch);
                }

            });

        modal.addEventListener("click", (event) => {

            if (event.target === modal) {
                this.closeSearch();
            }

        });

    },

    openSearch() {

        const modal = document.getElementById("cinemixSearch");

        modal.classList.add("visible");

        this.state.searchOpen = true;

        setTimeout(() => {

            document.getElementById("cinemixSearchInput").focus();

        }, 100);

    },

    closeSearch() {

        document.getElementById("cinemixSearch")
            .classList.remove("visible");

        this.state.searchOpen = false;

    },

    /* ======================================
       SEARCH DEBOUNCE
    ====================================== */

    debounceTimer: null,

    debounceSearch(query) {

        clearTimeout(this.debounceTimer);

        this.debounceTimer = setTimeout(() => {

            this.search(query);

        }, 450);

    },

    /* ======================================
       MAIN SEARCH ENGINE
    ====================================== */

    async search(query) {

        query = query.trim();

        if (query.length < 2) {

            this.showMessage("Enter at least 2 characters.");

            return;

        }

        this.state.currentSearch = query;

        this.state.loading = true;

        this.showLoading();

        const filter = this.state.currentFilter;

        try {

            const requests = [];

            if (filter === "all" || filter === "tv") {

                requests.push(this.searchTV(query));

            } else {

                requests.push(Promise.resolve([]));

            }

            if (filter === "all" || filter === "movie") {

                requests.push(this.searchMovies(query));

            } else {

                requests.push(Promise.resolve([]));

            }

            const [tvResults, movieResults] =
                await Promise.all(requests);

            this.state.results = [
                ...movieResults,
                ...tvResults
            ];

            this.renderResults(this.state.results);

        } catch (error) {

            console.error("CINEMIX search error:", error);

            this.showMessage(
                "Search failed. Please try again."
            );

        } finally {

            this.state.loading = false;

        }

    },

    /* ======================================
       TV SHOW SEARCH
       TVMAZE — NO API KEY
    ====================================== */

    async searchTV(query) {

        const response = await fetch(
            `${this.config.tvmaze}/search/shows?q=${encodeURIComponent(query)}`
        );

        if (!response.ok) {

            throw new Error("TV search unavailable.");

        }

        const data = await response.json();

        return data.map(item => {

            const show = item.show;

            return {

                id: "tvmaze_" + show.id,

                sourceId: show.id,

                type: "tv",

                title: show.name,

                year: show.premiered
                    ? show.premiered.substring(0, 4)
                    : "Unknown",

                poster: show.image
                    ? show.image.original || show.image.medium
                    : null,

                description: show.summary
                    ? show.summary.replace(/<[^>]*>/g, "")
                    : "No description available.",

                rating: show.rating
                    ? show.rating.average
                    : null,

                genres: show.genres || [],

                source: "TVmaze",

                language: show.language || "Unknown"

            };

        });

    },

    /* ======================================
       MOVIE SEARCH
       WIKIDATA — NO API KEY
    ====================================== */

    async searchMovies(query) {

        const searchURL =
            `${this.config.wikidata}?action=wbsearchentities` +
            `&search=${encodeURIComponent(query)}` +
            `&language=en` +
            `&uselang=en` +
            `&type=item` +
            `&limit=15` +
            `&format=json` +
            `&origin=*`;

        const searchResponse = await fetch(searchURL);

        if (!searchResponse.ok) {

            throw new Error("Movie search unavailable.");

        }

        const searchData = await searchResponse.json();

        const ids = searchData.search.map(item => item.id);

        if (!ids.length) return [];

        const detailsURL =
            `${this.config.wikidata}?action=wbgetentities` +
            `&ids=${ids.join("|")}` +
            `&props=claims|labels|descriptions` +
            `&languages=en` +
            `&format=json` +
            `&origin=*`;

        const detailsResponse = await fetch(detailsURL);

        if (!detailsResponse.ok) {

            throw new Error("Movie details unavailable.");

        }

        const detailsData = await detailsResponse.json();

        return ids.map(id => {

            const entity = detailsData.entities[id];

            if (!entity || !entity.claims) return null;

            const instances = entity.claims.P31 || [];

            const isMovie = instances.some(claim => {

                const value = claim.mainsnak
                    ?.datavalue?.value?.id;

                return value === "Q11424";

            });

            if (!isMovie) return null;

            const dateClaim = entity.claims.P577?.[0];

            const date = dateClaim?.mainsnak
                ?.datavalue?.value?.time;

            const imageClaim = entity.claims.P18?.[0];

            const imageName = imageClaim?.mainsnak
                ?.datavalue?.value;

            let poster = null;

            if (imageName) {

                poster =
                    "https://commons.wikimedia.org/wiki/Special:FilePath/" +
                    encodeURIComponent(imageName) +
                    "?width=500";

            }

            const description =
                entity.descriptions?.en?.value ||
                "Movie information unavailable.";

            return {

                id: "wikidata_" + id,

                sourceId: id,

                type: "movie",

                title: entity.labels?.en?.value || "Unknown",

                year: date
                    ? date.substring(1, 5)
                    : "Unknown",

                poster,

                description,

                rating: null,

                genres: [],

                source: "Wikidata"

            };

        }).filter(Boolean);

    },

    /* ======================================
       RENDER SEARCH RESULTS
    ====================================== */

    renderResults(results) {

        const container =
            document.getElementById("cinemixResults");

        if (!results.length) {

            this.showMessage(
                "No matching titles found. Try another search."
            );

            return;

        }

        container.innerHTML = results.map(item => {

            const userRating = this.getRating(item.id);

            const externalRating = item.rating !== null
                ? Number(item.rating).toFixed(1)
                : "Not available";

            return `

                <article class="result-card">

                    <img
                        src="${this.escapeHTML(item.poster || "")}"
                        class="result-poster"
                        alt="${this.escapeHTML(item.title)} poster"
                        loading="lazy"
                        onerror="this.style.visibility='hidden'"
                    >

                    <div class="result-info">

                        <span class="result-type">
                            ${item.type === "movie" ? "MOVIE" : "TV SHOW"}
                        </span>

                        <h3>
                            ${this.escapeHTML(item.title)}
                        </h3>

                        <p class="result-year">
                            ${this.escapeHTML(item.year)}
                        </p>

                        <p class="result-description">
                            ${this.escapeHTML(item.description)}
                        </p>

                        <p class="external-rating">
                            External rating:
                            ${externalRating}
                            ${item.rating !== null ? "/ 10" : ""}
                        </p>

                        <div class="user-rating">

                            <span>Your rating:</span>

                            <div class="rating-stars">

                                ${[1,2,3,4,5].map(star => `

                                    <button
                                        class="rating-star ${star <= userRating ? "selected" : ""}"
                                        data-id="${this.escapeHTML(item.id)}"
                                        data-star="${star}"
                                        aria-label="Rate ${star} out of 5"
                                    >
                                        ★
                                    </button>

                                `).join("")}

                            </div>

                        </div>

                        <button
                            class="details-button"
                            data-details="${this.escapeHTML(item.id)}"
                        >
                            View details →
                        </button>

                    </div>

                </article>

            `;

        }).join("");

        container.querySelectorAll(".rating-star")
            .forEach(button => {

                button.addEventListener("click", () => {

                    this.rate(
                        button.dataset.id,
                        Number(button.dataset.star)
                    );

                });

            });

        container.querySelectorAll(".details-button")
            .forEach(button => {

                button.addEventListener("click", () => {

                    const item = results.find(
                        result => result.id === button.dataset.details
                    );

                    if (item) this.showDetails(item);

                });

            });

    },

    /* ======================================
       RATING SYSTEM
    ====================================== */

    rate(id, rating) {

        if (rating < 1 || rating > 5) return;

        this.ratings[id] = rating;

        localStorage.setItem(
            "cinemix_ratings",
            JSON.stringify(this.ratings)
        );

        this.renderResults(this.state.results);

        console.log("CINEMIX rating saved:", id, rating);

    },

    getRating(id) {

        return this.ratings[id] || 0;

    },

    /* ======================================
       DETAILS INTERFACE
    ====================================== */

    createDetailInterface() {

        const modal = document.createElement("div");

        modal.id = "cinemixDetails";
        modal.className = "cinemix-modal";

        modal.innerHTML = `
            <div class="details-window">

                <button id="closeDetails"
                        class="close-button">
                    ✕
                </button>

                <div id="detailsContent"></div>

            </div>
        `;

        document.body.appendChild(modal);

        document.getElementById("closeDetails")
            .addEventListener("click", () => {

                modal.classList.remove("visible");

            });

    },

    showDetails(item) {

        const modal = document.getElementById("cinemixDetails");

        document.getElementById("detailsContent").innerHTML = `

            <div class="details-layout">

                <img
                    src="${this.escapeHTML(item.poster || "")}"
                    alt="${this.escapeHTML(item.title)}"
                >

                <div>

                    <span class="section-label">
                        ${item.type === "movie" ? "MOVIE" : "TV SHOW"}
                    </span>

                    <h2>${this.escapeHTML(item.title)}</h2>

                    <p>${this.escapeHTML(item.year)}</p>

                    <p>${this.escapeHTML(item.description)}</p>

                    <p>
                        External rating:
                        ${item.rating ?? "Not available"}
                    </p>

                    <p>
                        Your rating:
                        ${this.getRating(item.id) || "Not rated"}
                    </p>

                    <p class="source-credit">
                        Information provided by ${this.escapeHTML(item.source)}.
                    </p>

                </div>

            </div>

        `;

        modal.classList.add("visible");

    },

    /* ======================================
       POPULAR TV SHOWS
    ====================================== */

    async loadPopularTV() {

        const container =
            document.getElementById("popularTV");

        if (!container) return;

        try {

            const response = await fetch(
                `${this.config.tvmaze}/shows?page=0`
            );

            if (!response.ok) {

                throw new Error("TV catalog unavailable.");

            }

            const shows = await response.json();

            const selected = shows.slice(0, 6);

            container.innerHTML = selected.map(show => `

                <article class="movie-card">

                    <img
                        class="movie-poster"
                        src="${this.escapeHTML(show.image?.medium || "")}"
                        alt="${this.escapeHTML(show.name)}"
                        loading="lazy"
                    >

                    <div class="movie-info">

                        <h3>${this.escapeHTML(show.name)}</h3>

                        <p>
                            ${show.premiered
                                ? show.premiered.substring(0, 4)
                                : "TV Show"}
                        </p>

                        <div class="movie-rating">
                            ★ ${show.rating?.average ?? "N/A"}
                        </div>

                    </div>

                </article>

            `).join("");

        } catch (error) {

            console.error(error);

            container.innerHTML = `
                <p class="search-message">
                    TV catalog is temporarily unavailable.
                </p>
            `;

        }

    },

    /* ======================================
       HELPERS
    ====================================== */

    showLoading() {

        document.getElementById("cinemixResults").innerHTML = `

            <div class="loading-state">

                <span class="loader"></span>

                <p>Searching CINEMIX...</p>

            </div>

        `;

    },

    showMessage(message) {

        document.getElementById("cinemixResults").innerHTML = `

            <p class="search-message">
                ${this.escapeHTML(message)}
            </p>

        `;

    },

    escapeHTML(value) {

        return String(value).replace(/[&<>"']/g, char => ({

            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#039;"

        })[char]);

    },

    /* ======================================
       BUTTON EVENTS
    ====================================== */

    attachEvents() {

        const searchButton =
            document.querySelector(".icon-button");

        if (searchButton) {

            searchButton.addEventListener("click", () => {

                this.openSearch();

            });

        }

        const exploreButton =
            document.getElementById("exploreButton");

        if (exploreButton) {

            exploreButton.addEventListener("click", () => {

                this.openSearch();

            });

        }

        const joinButton =
            document.getElementById("joinButton");

        if (joinButton) {

            joinButton.addEventListener("click", () => {

                alert("CINEMIX accounts are coming in the backend phase.");

            });

        }

        const loginButton =
            document.getElementById("loginButton");

        if (loginButton) {

            loginButton.addEventListener("click", () => {

                alert("Login will be connected to CINEMIX authentication.");

            });

        }

    }

};


/* ==========================================
   START CINEMIX
========================================== */

document.addEventListener("DOMContentLoaded", () => {

    CINEMIX.init();

});
