// FILE: assets/js/pages/tenants.js
// Tenants Management - Full Backend Integration with Searchable Dropdowns

document.addEventListener("DOMContentLoaded", () => {
    renderLayout("tenants", "Tenants Management", "Search and manage every resident tenant of your property.");

    // ============================================
    // PERMISSION CHECKS
    // ============================================
    const canAddTenants = Permissions.canAdd('tenants');
    const canEditTenants = Permissions.canEdit('tenants');
    const canDeleteTenants = Permissions.canDelete('tenants');
    const canViewTenants = Permissions.canView('tenants');

    window.LK_TENANT_PERMS = {
        canAdd: canAddTenants,
        canEdit: canEditTenants,
        canDelete: canDeleteTenants,
        canView: canViewTenants
    };

    let currentFilter = "";
    let currentFilterType = "";
    let currentPgFilter = "all";
    let currentDocFilter = "all"; // "all" or "pending"
    let isEditMode = false;
    let editingTenantId = null;
    let allTenants = [];
    // App adoption map from existing activity-logs/users endpoint (no new API)
    let appActivityByTenantId = {};
    
    // Document status cache
    let documentStatusCache = {};
    let isDocumentCacheLoading = false;
    let documentCacheLoadComplete = false;

    // Apply URL query filters from sidebar submenus (existing filter keys only)
    (function applyUrlFilters() {
        const qs = new URLSearchParams(window.location.search);
        const f = qs.get('filter');
        const pg = qs.get('pg');
        if (pg) currentPgFilter = String(pg);
        if (!f) return;
        if (f === 'paid' || f === 'partially_paid' || f === 'unpaid') {
            currentFilter = 'status:' + f;
            currentFilterType = 'status';
        } else if (f === 'residency:national' || f === 'residency:international') {
            currentFilter = f;
            currentFilterType = 'residency';
        } else if (f === 'gender:male' || f === 'gender:female') {
            currentFilter = f;
            currentFilterType = 'gender';
        } else if (f === 'efrro-expiring') {
            currentFilter = '__EFRRO_EXPIRING__';
            currentFilterType = 'efrro';
        }
    })();

    const NATIONALITIES = [
        "Afghan", "Albanian", "Algerian", "Andorran", "Angolan", "Argentinian", "Armenian", "Australian",
        "Austrian", "Azerbaijani", "Bahamian", "Bahraini", "Bangladeshi", "Barbadian", "Belarusian", "Belgian",
        "Belizean", "Beninese", "Bhutanese", "Bolivian", "Bosnian", "Botswanan", "Brazilian", "British",
        "Bruneian", "Bulgarian", "Burkinabe", "Burmese", "Burundian", "Cambodian", "Cameroonian", "Canadian",
        "Chadian", "Chilean", "Chinese", "Colombian", "Comoran", "Congolese", "Costa Rican", "Croatian",
        "Cuban", "Cypriot", "Czech", "Danish", "Djiboutian", "Dominican", "Dutch", "Ecuadorian", "Egyptian",
        "Emirati", "English", "Eritrean", "Estonian", "Ethiopian", "Fijian", "Filipino", "Finnish", "French",
        "Gabonese", "Gambian", "Georgian", "German", "Ghanaian", "Greek", "Grenadian", "Guatemalan",
        "Guinean", "Guyanese", "Haitian", "Honduran", "Hungarian", "Icelandic", "Indonesian",
        "Iranian", "Iraqi", "Irish", "Israeli", "Italian", "Jamaican", "Japanese", "Jordanian",
        "Kazakhstani", "Kenyan", "Korean", "Kuwaiti", "Kyrgyz", "Laotian", "Latvian", "Lebanese",
        "Liberian", "Libyan", "Liechtensteiner", "Lithuanian", "Luxembourger", "Malagasy", "Malawian",
        "Malaysian", "Maldivian", "Malian", "Maltese", "Marshallese", "Mauritanian", "Mauritian",
        "Mexican", "Micronesian", "Moldovan", "Monacan", "Mongolian", "Montenegrin", "Moroccan",
        "Mozambican", "Namibian", "Nauruan", "Nepalese", "New Zealander", "Nicaraguan", "Nigerian",
        "North Korean", "Norwegian", "Omani", "Pakistani", "Palauan", "Palestinian", "Panamanian",
        "Papua New Guinean", "Paraguayan", "Peruvian", "Polish", "Portuguese", "Qatari", "Romanian",
        "Russian", "Rwandan", "Saint Lucian", "Salvadoran", "Samoan", "San Marinese", "Saudi Arabian",
        "Senegalese", "Serbian", "Seychellois", "Sierra Leonean", "Singaporean", "Slovak", "Slovenian",
        "Solomon Islander", "Somali", "South African", "South Korean", "Spanish", "Sri Lankan",
        "Sudanese", "Surinamese", "Swazi", "Swedish", "Swiss", "Syrian", "Taiwanese", "Tajik",
        "Tanzanian", "Thai", "Togolese", "Tongan", "Trinidadian", "Tunisian", "Turkish", "Turkmen",
        "Tuvaluan", "Ugandan", "Ukrainian", "Uruguayan", "Uzbek", "Vanuatuan", "Vatican",
        "Venezuelan", "Vietnamese", "Yemeni", "Zambian", "Zimbabwean"
    ];

    const COUNTRY_CODES = [
        { code: "+93", name: "Afghanistan" }, { code: "+355", name: "Albania" }, { code: "+213", name: "Algeria" },
        { code: "+376", name: "Andorra" }, { code: "+244", name: "Angola" }, { code: "+54", name: "Argentina" },
        { code: "+374", name: "Armenia" }, { code: "+61", name: "Australia" }, { code: "+43", name: "Austria" },
        { code: "+994", name: "Azerbaijan" }, { code: "+880", name: "Bangladesh" }, { code: "+375", name: "Belarus" },
        { code: "+32", name: "Belgium" }, { code: "+501", name: "Belize" }, { code: "+229", name: "Benin" },
        { code: "+975", name: "Bhutan" }, { code: "+591", name: "Bolivia" }, { code: "+387", name: "Bosnia" },
        { code: "+267", name: "Botswana" }, { code: "+55", name: "Brazil" }, { code: "+673", name: "Brunei" },
        { code: "+359", name: "Bulgaria" }, { code: "+226", name: "Burkina Faso" }, { code: "+257", name: "Burundi" },
        { code: "+855", name: "Cambodia" }, { code: "+237", name: "Cameroon" }, { code: "+1", name: "Canada/US" },
        { code: "+236", name: "CAR" }, { code: "+235", name: "Chad" }, { code: "+56", name: "Chile" },
        { code: "+86", name: "China" }, { code: "+57", name: "Colombia" }, { code: "+269", name: "Comoros" },
        { code: "+242", name: "Congo" }, { code: "+506", name: "Costa Rica" }, { code: "+385", name: "Croatia" },
        { code: "+53", name: "Cuba" }, { code: "+357", name: "Cyprus" }, { code: "+420", name: "Czech Republic" },
        { code: "+45", name: "Denmark" }, { code: "+253", name: "Djibouti" }, { code: "+1-767", name: "Dominica" },
        { code: "+1-809", name: "Dominican Republic" }, { code: "+593", name: "Ecuador" }, { code: "+20", name: "Egypt" },
        { code: "+503", name: "El Salvador" }, { code: "+240", name: "Equatorial Guinea" }, { code: "+291", name: "Eritrea" },
        { code: "+372", name: "Estonia" }, { code: "+268", name: "Eswatini" }, { code: "+251", name: "Ethiopia" },
        { code: "+679", name: "Fiji" }, { code: "+358", name: "Finland" }, { code: "+33", name: "France" },
        { code: "+241", name: "Gabon" }, { code: "+220", name: "Gambia" }, { code: "+995", name: "Georgia" },
        { code: "+49", name: "Germany" }, { code: "+233", name: "Ghana" }, { code: "+30", name: "Greece" },
        { code: "+1-473", name: "Grenada" }, { code: "+502", name: "Guatemala" }, { code: "+224", name: "Guinea" },
        { code: "+245", name: "Guinea-Bissau" }, { code: "+592", name: "Guyana" }, { code: "+509", name: "Haiti" },
        { code: "+504", name: "Honduras" }, { code: "+36", name: "Hungary" }, { code: "+354", name: "Iceland" },
        { code: "+91", name: "India" }, { code: "+62", name: "Indonesia" }, { code: "+98", name: "Iran" },
        { code: "+964", name: "Iraq" }, { code: "+353", name: "Ireland" }, { code: "+972", name: "Israel" },
        { code: "+39", name: "Italy" }, { code: "+1-876", name: "Jamaica" }, { code: "+81", name: "Japan" },
        { code: "+962", name: "Jordan" }, { code: "+7", name: "Kazakhstan" }, { code: "+254", name: "Kenya" },
        { code: "+686", name: "Kiribati" }, { code: "+850", name: "North Korea" }, { code: "+82", name: "South Korea" },
        { code: "+965", name: "Kuwait" }, { code: "+996", name: "Kyrgyzstan" }, { code: "+856", name: "Laos" },
        { code: "+371", name: "Latvia" }, { code: "+961", name: "Lebanon" }, { code: "+266", name: "Lesotho" },
        { code: "+231", name: "Liberia" }, { code: "+218", name: "Libya" }, { code: "+423", name: "Liechtenstein" },
        { code: "+370", name: "Lithuania" }, { code: "+352", name: "Luxembourg" }, { code: "+261", name: "Madagascar" },
        { code: "+265", name: "Malawi" }, { code: "+60", name: "Malaysia" }, { code: "+960", name: "Maldives" },
        { code: "+223", name: "Mali" }, { code: "+356", name: "Malta" }, { code: "+692", name: "Marshall Islands" },
        { code: "+222", name: "Mauritania" }, { code: "+230", name: "Mauritius" }, { code: "+52", name: "Mexico" },
        { code: "+691", name: "Micronesia" }, { code: "+373", name: "Moldova" }, { code: "+377", name: "Monaco" },
        { code: "+976", name: "Mongolia" }, { code: "+382", name: "Montenegro" }, { code: "+212", name: "Morocco" },
        { code: "+258", name: "Mozambique" }, { code: "+95", name: "Myanmar" }, { code: "+264", name: "Namibia" },
        { code: "+674", name: "Nauru" }, { code: "+977", name: "Nepal" }, { code: "+31", name: "Netherlands" },
        { code: "+64", name: "New Zealand" }, { code: "+505", name: "Nicaragua" }, { code: "+227", name: "Niger" },
        { code: "+234", name: "Nigeria" }, { code: "+389", name: "North Macedonia" }, { code: "+47", name: "Norway" },
        { code: "+968", name: "Oman" }, { code: "+92", name: "Pakistan" }, { code: "+680", name: "Palau" },
        { code: "+970", name: "Palestine" }, { code: "+507", name: "Panama" }, { code: "+675", name: "Papua New Guinea" },
        { code: "+595", name: "Paraguay" }, { code: "+51", name: "Peru" }, { code: "+63", name: "Philippines" },
        { code: "+48", name: "Poland" }, { code: "+351", name: "Portugal" }, { code: "+974", name: "Qatar" },
        { code: "+40", name: "Romania" }, { code: "+7", name: "Russia" }, { code: "+250", name: "Rwanda" },
        { code: "+1-869", name: "Saint Kitts" }, { code: "+1-758", name: "Saint Lucia" }, { code: "+1-784", name: "Saint Vincent" },
        { code: "+685", name: "Samoa" }, { code: "+378", name: "San Marino" }, { code: "+239", name: "Sao Tome" },
        { code: "+966", name: "Saudi Arabia" }, { code: "+221", name: "Senegal" }, { code: "+381", name: "Serbia" },
        { code: "+248", name: "Seychelles" }, { code: "+232", name: "Sierra Leone" }, { code: "+65", name: "Singapore" },
        { code: "+421", name: "Slovakia" }, { code: "+386", name: "Slovenia" }, { code: "+677", name: "Solomon Islands" },
        { code: "+252", name: "Somalia" }, { code: "+27", name: "South Africa" }, { code: "+211", name: "South Sudan" },
        { code: "+34", name: "Spain" }, { code: "+94", name: "Sri Lanka" }, { code: "+249", name: "Sudan" },
        { code: "+597", name: "Suriname" }, { code: "+46", name: "Sweden" }, { code: "+41", name: "Switzerland" },
        { code: "+963", name: "Syria" }, { code: "+886", name: "Taiwan" }, { code: "+992", name: "Tajikistan" },
        { code: "+255", name: "Tanzania" }, { code: "+66", name: "Thailand" }, { code: "+670", name: "Timor-Leste" },
        { code: "+228", name: "Togo" }, { code: "+676", name: "Tonga" }, { code: "+1-868", name: "Trinidad" },
        { code: "+216", name: "Tunisia" }, { code: "+90", name: "Turkey" }, { code: "+993", name: "Turkmenistan" },
        { code: "+688", name: "Tuvalu" }, { code: "+256", name: "Uganda" }, { code: "+380", name: "Ukraine" },
        { code: "+971", name: "UAE" }, { code: "+44", name: "UK" }, { code: "+1", name: "USA" },
        { code: "+598", name: "Uruguay" }, { code: "+998", name: "Uzbekistan" }, { code: "+678", name: "Vanuatu" },
        { code: "+379", name: "Vatican" }, { code: "+58", name: "Venezuela" }, { code: "+84", name: "Vietnam" },
        { code: "+967", name: "Yemen" }, { code: "+260", name: "Zambia" }, { code: "+263", name: "Zimbabwe" }
    ];

    const COUNTRY_CODES_DISPLAY = COUNTRY_CODES.map(c => ({
        ...c,
        display: `${c.code} ${c.name}`
    }));

    // ============================================
    // DOCUMENT STATUS CHECKING
    // ============================================
    // Aadhaar has two sides: front and back, for the tenant and for the parent.
    // An older single-sided upload (tenant_aadhaar / parent_aadhaar) still counts as the FRONT.
    const DOC_LEGACY_ALIAS = { tenant_aadhaar_front: 'tenant_aadhaar', parent_aadhaar_front: 'parent_aadhaar' };
    const hasDocType = (uploadedTypes, key) => uploadedTypes.includes(key) || (DOC_LEGACY_ALIAS[key] && uploadedTypes.includes(DOC_LEGACY_ALIAS[key]));
    const NATIONAL_DOC_KEYS = ['passport_photo', 'signature', 'tenant_aadhaar_front', 'tenant_aadhaar_back', 'parent_aadhaar_front', 'parent_aadhaar_back', 'university_id', 'agreement'];

    function getRequiredDocumentTypes(residency) {
        if (residency === 'national') {
            return NATIONAL_DOC_KEYS;
        } else {
            return ['passport_photo', 'signature', 'passport', 'visa', 'arrival_stamp', 'c_form', 'efrro', 'university_id', 'agreement'];
        }
    }

    async function checkTenantDocuments(tenantId, residency) {
        // Return from cache if available
        if (documentStatusCache[tenantId] !== undefined) {
            return documentStatusCache[tenantId];
        }

        try {
            const res = await API.documents.admin.getByTenant(tenantId);
            let docs = [];
            
            if (res.success && res.data) {
                if (Array.isArray(res.data)) {
                    docs = res.data;
                } else if (res.data.uploaded_documents && Array.isArray(res.data.uploaded_documents)) {
                    docs = res.data.uploaded_documents;
                } else if (res.data.documents && Array.isArray(res.data.documents)) {
                    docs = res.data.documents;
                }
            }
            
            const uploadedTypes = docs.map(d => d.document_type);
            const requiredTypes = getRequiredDocumentTypes(residency || 'national');
            const missing = requiredTypes.filter(type => !hasDocType(uploadedTypes, type));
            const hasAll = missing.length === 0;
            
            // Cache the result
            documentStatusCache[tenantId] = hasAll;
            return hasAll;
        } catch (error) {
            // On error, assume documents are missing (safer for filtering)
            documentStatusCache[tenantId] = false;
            return false;
        }
    }

    async function preloadDocumentStatus(tenants) {
        if (isDocumentCacheLoading || documentCacheLoadComplete) return;
        isDocumentCacheLoading = true;
        try {
            // One request for every tenant (was: one request per tenant).
            const res = await API.documents.admin.statusSummary();
            if (res && res.success && res.data) {
                tenants.forEach(t => {
                    const row = res.data[t.id];
                    documentStatusCache[t.id] = row ? row.complete : false;
                });
            } else throw new Error('summary unavailable');
        } catch (_) {
            // Older backend: fall back to per-tenant checks, 8 at a time.
            const ids = tenants.filter(t => documentStatusCache[t.id] === undefined).map(t => t.id);
            for (let i = 0; i < ids.length; i += 8) {
                await Promise.all(ids.slice(i, i + 8).map(id => {
                    const tenant = tenants.find(t => t.id === id);
                    return checkTenantDocuments(id, tenant?.residency || 'national');
                }));
            }
        }
        isDocumentCacheLoading = false;
        documentCacheLoadComplete = true;
        updatePendingDocsBadge();
        if (currentDocFilter === 'pending') renderTable();
    }

    function updatePendingDocsBadge() {
        const pendingCount = allTenants.filter(t => {
            if (documentStatusCache[t.id] !== undefined) {
                return documentStatusCache[t.id] === false;
            }
            return false;
        }).length;
        
        const badge = document.getElementById('pendingDocsBadge');
        if (badge) {
            if (pendingCount > 0) {
                badge.textContent = pendingCount;
                badge.classList.add('show');
            } else {
                badge.classList.remove('show');
            }
        }
    }

    // ============================================
    // SEARCHABLE DROPDOWN HELPERS
    // ============================================
    function createSearchableDropdown(options, containerId, hiddenInputId, searchInputId, optionsContainerId, displayKey = null) {
        const container = document.getElementById(containerId);
        if (!container) return null;

        const hiddenInput = document.getElementById(hiddenInputId);
        const searchInput = document.getElementById(searchInputId);
        const optionsContainer = document.getElementById(optionsContainerId);

        if (!hiddenInput || !searchInput || !optionsContainer) return null;

        let allItems = options;

        function renderOptions(filterText, openPanel = true) {
            const term = filterText ? filterText.toLowerCase().trim() : '';
            let filteredItems = allItems;

            if (term) {
                filteredItems = allItems.filter(item => {
                    const displayText = typeof item === 'string' ? item : item[displayKey];
                    return displayText.toLowerCase().includes(term);
                });
            }

            if (filteredItems.length === 0) {
                optionsContainer.innerHTML = `<div class="no-results">No results found for "${filterText || ''}"</div>`;
                if (openPanel) optionsContainer.classList.add('show');
                return;
            }

            optionsContainer.innerHTML = filteredItems.map(item => {
                const displayText = typeof item === 'string' ? item : item[displayKey];
                const isSelected = hiddenInput.value === (typeof item === 'string' ? item : item.code || item[displayKey]);
                return `<div class="option-item ${isSelected ? 'selected' : ''}" data-value="${typeof item === 'string' ? item : item.code || item[displayKey]}">${displayText}</div>`;
            }).join('');

            optionsContainer.querySelectorAll('.option-item').forEach(el => {
                el.addEventListener('click', function(e) {
                    e.stopPropagation();
                    const value = this.dataset.value;
                    hiddenInput.value = value;
                    searchInput.value = value;
                    optionsContainer.classList.remove('show');
                    const event = new Event('change', { bubbles: true });
                    hiddenInput.dispatchEvent(event);
                    document.querySelectorAll('.dropdown-options').forEach(d => d.classList.remove('show'));
                });
            });

            if (openPanel) optionsContainer.classList.add('show');
        }

        searchInput.addEventListener('focus', function(e) {
            e.stopPropagation();
            document.querySelectorAll('.dropdown-options').forEach(d => d.classList.remove('show'));
            renderOptions(this.value, true);
        });

        searchInput.addEventListener('input', function(e) {
            e.stopPropagation();
            renderOptions(this.value, true);
        });

        searchInput.addEventListener('click', function(e) {
            e.stopPropagation();
            renderOptions(this.value, true);
        });

        document.addEventListener('click', function(e) {
            if (!container.contains(e.target)) {
                optionsContainer.classList.remove('show');
            }
        });

        searchInput.addEventListener('keydown', function(e) {
            const items = optionsContainer.querySelectorAll('.option-item');
            if (items.length === 0) return;

            let currentIndex = -1;
            items.forEach((el, i) => {
                if (el.classList.contains('selected')) currentIndex = i;
            });

            if (e.key === 'ArrowDown') {
                e.preventDefault();
                currentIndex = Math.min(currentIndex + 1, items.length - 1);
                items.forEach(el => el.classList.remove('selected'));
                items[currentIndex].classList.add('selected');
                items[currentIndex].scrollIntoView({ block: 'nearest' });
            } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                currentIndex = Math.max(currentIndex - 1, 0);
                items.forEach(el => el.classList.remove('selected'));
                items[currentIndex].classList.add('selected');
                items[currentIndex].scrollIntoView({ block: 'nearest' });
            } else if (e.key === 'Enter') {
                e.preventDefault();
                const selected = optionsContainer.querySelector('.option-item.selected');
                if (selected) {
                    selected.click();
                } else if (items.length > 0) {
                    items[0].click();
                }
            } else if (e.key === 'Escape') {
                optionsContainer.classList.remove('show');
                this.blur();
            }
        });

        if (hiddenInput.value) {
            searchInput.value = hiddenInput.value;
        }

        renderOptions('', false);

        return {
            setValue: function(value) {
                hiddenInput.value = value;
                searchInput.value = value;
                renderOptions(value, false);
            },
            getValue: function() {
                return hiddenInput.value;
            },
            refresh: function() {
                renderOptions(searchInput.value, false);
            }
        };
    }

    function createSearchableDropdownForElement(options, container, hiddenInput, searchInput, optionsContainer, displayKey = null) {
        let allItems = options;

        function renderOptions(filterText, openPanel = true) {
            const term = filterText ? filterText.toLowerCase().trim() : '';
            let filteredItems = allItems;

            if (term) {
                filteredItems = allItems.filter(item => {
                    const displayText = typeof item === 'string' ? item : item[displayKey];
                    return displayText.toLowerCase().includes(term);
                });
            }

            if (filteredItems.length === 0) {
                optionsContainer.innerHTML = `<div class="no-results">No results found</div>`;
                if (openPanel) optionsContainer.classList.add('show');
                return;
            }

            optionsContainer.innerHTML = filteredItems.map(item => {
                const displayText = typeof item === 'string' ? item : item[displayKey];
                const isSelected = hiddenInput.value === (typeof item === 'string' ? item : item.code || item[displayKey]);
                return `<div class="option-item ${isSelected ? 'selected' : ''}" data-value="${typeof item === 'string' ? item : item.code || item[displayKey]}">${displayText}</div>`;
            }).join('');

            optionsContainer.querySelectorAll('.option-item').forEach(el => {
                el.addEventListener('click', function(e) {
                    e.stopPropagation();
                    const value = this.dataset.value;
                    hiddenInput.value = value;
                    searchInput.value = value;
                    optionsContainer.classList.remove('show');
                    const event = new Event('change', { bubbles: true });
                    hiddenInput.dispatchEvent(event);
                    document.querySelectorAll('.dropdown-options').forEach(d => d.classList.remove('show'));
                });
            });

            if (openPanel) optionsContainer.classList.add('show');
        }

        searchInput.addEventListener('focus', function(e) {
            e.stopPropagation();
            document.querySelectorAll('.dropdown-options').forEach(d => d.classList.remove('show'));
            renderOptions(this.value, true);
        });

        searchInput.addEventListener('input', function(e) {
            e.stopPropagation();
            renderOptions(this.value, true);
        });

        searchInput.addEventListener('click', function(e) {
            e.stopPropagation();
            renderOptions(this.value, true);
        });

        document.addEventListener('click', function(e) {
            if (!container.contains(e.target)) {
                optionsContainer.classList.remove('show');
            }
        });

        searchInput.addEventListener('keydown', function(e) {
            const items = optionsContainer.querySelectorAll('.option-item');
            if (items.length === 0) return;

            let currentIndex = -1;
            items.forEach((el, i) => {
                if (el.classList.contains('selected')) currentIndex = i;
            });

            if (e.key === 'ArrowDown') {
                e.preventDefault();
                currentIndex = Math.min(currentIndex + 1, items.length - 1);
                items.forEach(el => el.classList.remove('selected'));
                items[currentIndex].classList.add('selected');
                items[currentIndex].scrollIntoView({ block: 'nearest' });
            } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                currentIndex = Math.max(currentIndex - 1, 0);
                items.forEach(el => el.classList.remove('selected'));
                items[currentIndex].classList.add('selected');
                items[currentIndex].scrollIntoView({ block: 'nearest' });
            } else if (e.key === 'Enter') {
                e.preventDefault();
                const selected = optionsContainer.querySelector('.option-item.selected');
                if (selected) {
                    selected.click();
                } else if (items.length > 0) {
                    items[0].click();
                }
            } else if (e.key === 'Escape') {
                optionsContainer.classList.remove('show');
                this.blur();
            }
        });

        if (hiddenInput.value) {
            searchInput.value = hiddenInput.value;
        }

        renderOptions('', false);

        return {
            setValue: function(value) {
                hiddenInput.value = value;
                searchInput.value = value;
                renderOptions(value, false);
            },
            getValue: function() {
                return hiddenInput.value;
            },
            refresh: function() {
                renderOptions(searchInput.value, false);
            }
        };
    }

    // ============================================
    // DOCUMENT HANDLING
    // ============================================
    // Reads the document in the browser (OCR) and fills the tenant fields. See assets/js/doc-extract.js
    const AUTOFILL_FIELDS = {
        full_name: ['Full name', '.tenant-name'], gender: ['Gender', '.tenant-gender'], residency: ['Residency', '.tenant-residency'],
        nationality: ['Nationality', '.tenant-nationality-search'], phone_code: ['Country code', '.tenant-code-search'],
        phone: ['Phone', '.tenant-phone'], international_phone: ['International phone', '.tenant-international-phone'],
        cform: ['C-Form number', '.tenant-cform'], arrival_date: ['Arrival date', '.tenant-arrival-date'],
        period_of_stay: ['Period of stay', '.tenant-period-of-stay'], aadhaar: ['Aadhaar ID', '.tenant-aadhaar']
    };
    const AUTOFILL_ORDER = ['residency', 'full_name', 'gender', 'nationality', 'phone_code', 'phone', 'international_phone', 'cform', 'arrival_date', 'period_of_stay', 'aadhaar'];

    function setFieldValue(entry, key, value) {
        const [label, sel] = AUTOFILL_FIELDS[key];
        const el = fieldFor(entry, sel);
        if (!el) return { ok: false };
        const current = (el.value || '').trim();
        if (key === 'residency') {
            if (current) return { ok: current === value, kept: current !== value };
            el.value = value; el.dispatchEvent(new Event('change', { bubbles: true })); mark(el); return { ok: true };
        }
        if (key === 'nationality' || key === 'phone_code') {
            const hidden = entry.querySelector(key === 'nationality' ? '.tenant-nationality' : '.tenant-code');
            const existing = key === 'phone_code' ? (hidden?.value === '+91' && !el.dataset.touched ? '' : current) : current;
            if (existing && existing !== value) return { ok: false, kept: true };
            el.value = value; if (hidden) hidden.value = value; mark(el); return { ok: true };
        }
        if (current && current !== value) return { ok: false, kept: true };
        if (el.tagName === 'SELECT' && ![...el.options].some(o => o.value === value)) return { ok: false };
        el.value = value; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); mark(el);
        return { ok: true };
    }
    // Stay dates live in the shared Stay & payment block unless this tenant has their own.
    const fieldFor = (entry, sel) => OWN_STAY_FIELDS.includes(sel) ? stayField(entry, sel) : entry.querySelector(sel);
    function mark(el) {
        el.classList.add('lk-autofilled');
        el.addEventListener('input', () => el.classList.remove('lk-autofilled'), { once: true });
        el.addEventListener('change', () => el.classList.remove('lk-autofilled'), { once: true });
    }
    function displayValue(key, v) {
        if (key === 'arrival_date') return formatDate(v);
        if (key === 'period_of_stay') return v + (v === '1' ? ' month' : ' months');
        if (key === 'gender') return v.charAt(0).toUpperCase() + v.slice(1);
        if (key === 'residency') return v === 'international' ? 'International' : 'National';
        if (key === 'aadhaar') return v.replace(/(\d{4})(\d{4})(\d{4})/, '$1 $2 $3');
        return v;
    }

    // Which auto-fillable fields still need a value for this tenant (depends on residency).
    function remainingFields(entry) {
        const res = (entry.querySelector('.tenant-residency') || {}).value;
        const want = res === 'international' ? ['full_name', 'gender', 'nationality', 'phone', 'international_phone', 'cform', 'arrival_date', 'period_of_stay']
            : res === 'national' ? ['full_name', 'gender', 'phone', 'aadhaar']
            : ['residency', 'full_name', 'gender', 'phone'];
        return want.filter(k => { const el = fieldFor(entry, AUTOFILL_FIELDS[k][1]); return el && !(el.value || '').trim(); });
    }

    // Reads one or MANY documents (photos / PDFs) one after another. Every document only
    // fills the fields that are still empty, so several documents build up the full form.
    async function handleDocumentUpload(input, entry) {
        const files = (Array.isArray(input) ? input : [input]).filter(Boolean);
        if (!files.length) return;
        const X = LKUI.esc;
        const box = entry.querySelector('.doc-upload-container');
        const btn = entry.querySelector('.btn-attach-doc');
        let panel = box.querySelector('.autofill-result');
        if (!panel) { panel = document.createElement('div'); panel.className = 'autofill-result mt-3'; box.appendChild(panel); }
        let list = panel.querySelector('.ar-list'), sum = panel.querySelector('.ar-summary');
        if (!list) { panel.innerHTML = '<div class="ar-list d-flex flex-column gap-2"></div><div class="ar-summary mt-3"></div>'; list = panel.querySelector('.ar-list'); sum = panel.querySelector('.ar-summary'); }
        btn.disabled = true;
        let totalFilled = 0;

        for (const file of files) {
            const row = document.createElement('div');
            row.className = 'ar-doc p-2 rounded-3';
            row.style.cssText = 'border:1px solid var(--border);background:var(--surface)';
            const head = `<div class="d-flex align-items-center gap-2"><i class="bi bi-file-earmark-text"></i><b class="text-truncate" style="max-width:55%">${X(file.name)}</b><span class="text-muted-soft small">${(file.size / 1024).toFixed(0)} KB</span><span class="ms-auto ar-state"></span></div>`;
            row.innerHTML = head + '<div class="ar-body small mt-1"></div>';
            list.appendChild(row);
            const state = row.querySelector('.ar-state'), body = row.querySelector('.ar-body');
            if (file.size > 25 * 1024 * 1024) { state.innerHTML = '<span class="chip chip-red">Too large</span>'; body.textContent = 'This file is larger than 25 MB. Please use a smaller scan.'; continue; }
            if (!/^image\//.test(file.type) && !/\.pdf$/i.test(file.name)) { state.innerHTML = '<span class="chip chip-red">Unsupported</span>'; body.textContent = 'Only photos (JPG, PNG, WEBP) and PDF files can be read.'; continue; }
            state.innerHTML = '<span class="spinner-border spinner-border-sm"></span>';
            body.innerHTML = '<span class="ar-status">Starting…</span><div class="progress mt-1" style="height:4px"><div class="progress-bar ar-bar" style="width:6%;background:var(--lk-green)"></div></div>';
            const statusEl = body.querySelector('.ar-status'), bar = body.querySelector('.ar-bar');
            try {
                const res = await LKDocExtract.run(file, {
                    nationalities: NATIONALITIES,
                    countryCodes: COUNTRY_CODES.map(c => c.code),
                    countryNames: COUNTRY_CODES.map(c => c.name),
                    onStatus: (msg, pi, total) => { statusEl.textContent = msg; const m = /pass (\d) of (\d)/.exec(msg); if (m) bar.style.width = Math.min(95, 8 + (((pi || 0) + (+m[1] - 1) / +m[2]) / (total || 1)) * 87) + '%'; }
                });
                const filled = [], kept = [];
                AUTOFILL_ORDER.forEach(k => {
                    if (res.fields[k] === undefined) return;
                    const r = setFieldValue(entry, k, res.fields[k]);
                    if (r.ok) filled.push(k); else if (r.kept) kept.push(k);
                });
                totalFilled += filled.length;
                state.innerHTML = filled.length ? `<span class="chip chip-green"><i class="bi bi-magic"></i> ${filled.length} filled</span>` : '<span class="chip chip-amber">Nothing new</span>';
                const lines = filled.map(k => `<li><span class="ar-l">${X(AUTOFILL_FIELDS[k][0])}</span><b>${X(displayValue(k, res.fields[k]))}</b>${res.confidence[k] === 'check' ? '<span class="chip chip-amber ms-1">check</span>' : ''}</li>`).join('');
                const extra = [];
                if (res.extra.passport_no) extra.push(`Passport ${res.extra.passport_no}`);
                if (res.extra.visa_valid_till) extra.push(`Visa valid till ${displayValue('arrival_date', res.extra.visa_valid_till)}`);
                if (res.extra.dob) extra.push(`Date of birth ${displayValue('arrival_date', res.extra.dob)}`);
                const notes = [...res.notes];
                if (kept.length) notes.push(`Left as already entered: ${kept.map(k => AUTOFILL_FIELDS[k][0]).join(', ')}.`);
                body.innerHTML = `<div class="text-muted-soft">Read as ${X(res.kinds.join(' + ') || 'a document')}</div>` + (lines ? `<ul class="ar-fields mt-1 mb-1">${lines}</ul>` : '') +
                    (extra.length ? `<div class="form-text">Also found: ${X(extra.join(' · '))}</div>` : '') + notes.map(n => `<div class="form-text text-warning-emphasis"><i class="bi bi-info-circle me-1"></i>${X(n)}</div>`).join('');
            } catch (err) {
                console.error('Auto-fill failed:', err);
                state.innerHTML = '<span class="chip chip-red">Failed</span>';
                body.textContent = (err && err.message ? err.message : 'Could not read this document.') + ' You can fill the form manually.';
            }
        }

        const left = remainingFields(entry);
        sum.innerHTML = left.length
            ? `<div class="ar-warn"><i class="bi bi-hourglass-split"></i> Still empty: <b>${X(left.map(k => AUTOFILL_FIELDS[k][0]).join(', '))}</b>.<div class="small mt-1">Add another document to fill these, or type them in.</div></div>`
            : `<div class="ar-ok"><i class="bi bi-check2-circle"></i> All the main fields are filled. Please check them against the documents before saving.</div>`;
        btn.innerHTML = '<i class="bi bi-plus-lg me-1"></i>Add another document';
        btn.disabled = false;
        entry.querySelector('.doc-file-input').value = '';
        if (totalFilled) showToast(`Auto-filled ${totalFilled} field${totalFilled === 1 ? '' : 's'}. Please verify them.`, 'success');
        else showToast('Nothing new could be read from ' + (files.length > 1 ? 'those files.' : 'that file.'), 'warning');
    }

    function toDateInputValue(dateStr) {
        if (!dateStr) return '';
        if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr;
        const d = new Date(dateStr);
        if (isNaN(d.getTime())) return '';
        const yyyy = d.getFullYear();
        const mm = String(d.getMonth() + 1).padStart(2, '0');
        const dd = String(d.getDate()).padStart(2, '0');
        return `${yyyy}-${mm}-${dd}`;
    }

    // ============================================
    // FETCH TENANTS
    // ============================================
    async function loadAppActivityMap() {
        // Reuse existing activity-logs/users endpoint — no new API
        try {
            if (!API.activityLogs || typeof API.activityLogs.users !== 'function') return;
            const r = await API.activityLogs.users({ role: 'tenant' });
            const list = r?.data || [];
            const map = {};
            list.forEach(u => {
                if (u && u.id != null) {
                    map[String(u.id)] = {
                        status: u.status || null,
                        installed: !!u.installed,
                        logged_in: !!u.logged_in,
                        uninstalled: !!u.uninstalled,
                        app_version: u.app_version || null,
                        platforms: u.platforms || '',
                        platform: u.platform || null,
                        last_app_activity: u.last_app_activity || null
                    };
                }
            });
            appActivityByTenantId = map;
        } catch (_) {
            // Non-fatal — App Status columns simply stay as unknown
        }
    }

    async function loadTenants() {
        const tbody = document.getElementById("tenantsTbody");
        // Keep the current rows visible while refreshing after a save/delete.
        if (!allTenants?.length) PAGE_LOADER.table(tbody, 16, "Loading tenants...");
        PAGE_LOADER.hideEmpty("tenantsEmpty");
        try {
            const params = {};
            if (currentPgFilter !== "all") params.pg_id = currentPgFilter;
            // Don't send status/gender/residency filters as search — applied client-side
            if (currentFilter && currentFilter !== "__EFRRO_EXPIRING__" && currentFilterType === "text") {
                params.search = currentFilter;
            }

            // App activity is extra information: never make the list wait for it.
            const activity = loadAppActivityMap();
            const response = await API.tenants.getAll(params);
            if (response.success) {
                allTenants = (response.data || []).filter(t => t.role !== 'guest');
                // Merge app status for first-look observations in Tenants Management
                window.LK_TENANTS = allTenants;
                
                // Reset document cache when tenants are reloaded
                documentStatusCache = {};
                documentCacheLoadComplete = false;
                
                // Preload document status in background
                preloadDocumentStatus(allTenants);

                // Sync search input with URL/filter state for visible feedback
                const searchInput = document.getElementById("tenantSearch");
                // (filter chips are shown in the heading; the search box only holds what you type)
                
                renderTable();
                renderStats();
                populatePgFilter();
                const list = allTenants;
                activity.then(() => {
                    if (list !== allTenants) return;
                list.forEach(t => {
                    const a = appActivityByTenantId[String(t.id)];
                    if (a) {
                        t._app_status = a.status;
                        t._app_installed = a.installed;
                        t._app_logged_in = a.logged_in;
                        t._app_uninstalled = a.uninstalled;
                        t._app_version = a.app_version;
                        t._app_platforms = String(a.platforms || '').split(',').filter(Boolean);
                        t._app_platform = a.platform;
                        t._last_app_activity = a.last_app_activity;
                    }
                });
                    renderTable();
                });
            } else {
                showToast(response.message || "Failed to load tenants", "danger");
            }
        } catch (error) {
            const tbody = document.getElementById("tenantsTbody");
            if (tbody) tbody.innerHTML = `<tr><td colspan="6" class="text-center py-5 text-danger">Failed to load tenants. Please try again.</td></tr>`;
            showToast("Error loading tenants: " + error.message, "danger");
        }
    }

    // ============================================
    // RENDER STATS
    // ============================================
    function renderStats() {
        const tenants = allTenants || [];
        const national = tenants.filter(t => t.residency === 'national').length;
        const international = tenants.filter(t => t.residency === 'international').length;
        const male = tenants.filter(t => t.gender === 'male').length;
        const female = tenants.filter(t => t.gender === 'female').length;

        // BILL STATUS is the source of truth for this column.
        // This is especially important for grouped bills: one verified payment
        // settles the shared bill for every member of the group, even though
        // only one member may have submitted the payment.
        const getBillStatus = (tenant) => {
            const status = String(tenant?.bill_status || '').toLowerCase().trim();
            if (status === 'paid' || status === 'partially_paid' || status === 'unpaid' || status === 'delayed' || status === 'overdue') {
                return status;
            }
            // Backward-compatible fallback only when the API does not provide bill_status.
            if (tenant?.paid_from && tenant?.paid_till) {
                const today = new Date();
                const paidTill = new Date(tenant.paid_till);
                if (paidTill >= today) return 'paid';
                if (Number(tenant?.total_paid_amount || 0) > 0) return 'partially_paid';
            }
            return 'unpaid';
        };

        const paid = tenants.filter(t => getBillStatus(t) === 'paid').length;
        const partiallyPaid = tenants.filter(t => getBillStatus(t) === 'partially_paid').length;
        const unpaid = tenants.filter(t => ['unpaid', 'delayed', 'overdue'].includes(getBillStatus(t))).length;

        const expiringEFRRO = tenants.filter(t => {
            if (t.residency !== 'international' || !t.efrro_till) return false;
            const today = new Date();
            const expiryDate = new Date(t.efrro_till);
            const diffDays = Math.ceil((expiryDate - today) / (1000 * 60 * 60 * 24));
            return diffDays <= 30;
        });

        const stats = [
            { label: "Total Tenants", value: tenants.length, icon: "bi-people-fill", color: "var(--lk-green)", filter: "all" },
            { label: "National", value: national, icon: "bi-flag-fill", color: "var(--info)", filter: "residency:national" },
            { label: "International", value: international, icon: "bi-globe2", color: "var(--warning)", filter: "residency:international" },
            { label: "Male", value: male, icon: "bi-gender-male", color: "var(--heading)", filter: "gender:male" },
            { label: "Female", value: female, icon: "bi-gender-female", color: "var(--danger)", filter: "gender:female" },
            { label: "Paid", value: paid, icon: "bi-check-circle", color: "var(--success)", filter: "paid" },
            { label: "Partially Paid", value: partiallyPaid, icon: "bi-hourglass-split", color: "var(--warning)", filter: "partially_paid" },
            { label: "Unpaid", value: unpaid, icon: "bi-exclamation-circle", color: "var(--danger)", filter: "unpaid" },
            { label: "e-FRRO Expiring / Expired", value: expiringEFRRO.length, icon: "bi-clock-history", color: "#e74c3c", filter: "efrro-expiring" }
        ];

        document.getElementById("tenantStats").innerHTML = stats.map(s => `
            <div class="col-6 col-md-4 col-lg">
                <div class="stat-card hover-lift" onclick="filterByStat('${s.filter}')">
                    <div class="stat-icon" style="background:${s.color}22;color:${s.color};"><i class="bi ${s.icon}"></i></div>
                    <div><div class="stat-value">${s.value}</div><div class="stat-label">${lkEsc(s.label)}</div></div>
                </div>
            </div>
        `).join("");

        // Active and all-tenant counts belong to Tenants Management, not Archive.
        document.querySelectorAll("#tenantStats .tenant-extra-stat").forEach(el => el.remove());
        if (API.tenants.archiveStats) {
            API.tenants.archiveStats().then(res => {
                if (!res?.success || !res.data) return;
                const d = res.data;
                const extra = [
                    { label: "Active", value: d.active_count ?? tenants.length, icon: "bi-person-check", color: "var(--success)" },
                    { label: "All (active + inactive)", value: (Number(d.active_count) || 0) + (Number(d.checked_out_count) || 0) + (Number(d.archived_count) || 0), icon: "bi-people", color: "var(--lk-green)" }
                ];
                const container = document.getElementById("tenantStats");
                extra.forEach(item => {
                    const col = document.createElement("div");
                    col.className = "col-6 col-md-4 col-lg tenant-extra-stat";
                    col.innerHTML = `<div class="stat-card"><div class="stat-icon" style="background:${item.color}22;color:${item.color};"><i class="bi ${item.icon}"></i></div><div><div class="stat-value">${item.value}</div><div class="stat-label">${lkEsc(item.label)}</div></div></div>`;
                    container.appendChild(col);
                });
            }).catch(() => {});
        }
    }

    window.filterByStat = function(filter) {
        const searchInput = document.getElementById("tenantSearch");
        
        // Clear pending docs filter when clicking stats
        const pendingDocsBtn = document.getElementById("pendingDocsFilter");
        if (pendingDocsBtn) {
            pendingDocsBtn.classList.remove('active');
        }
        currentDocFilter = "all";
        
        currentFilterType = "";
        currentFilter = "";
        
        if (filter === "all") {
            searchInput.value = "";
            currentFilter = "";
            currentFilterType = "";
        } else if (filter === "efrro-expiring") {
            currentFilter = "__EFRRO_EXPIRING__";
            currentFilterType = "efrro";
        } else if (filter === "residency:national") {
            currentFilter = "residency:national";
            currentFilterType = "residency";
        } else if (filter === "residency:international") {
            currentFilter = "residency:international";
            currentFilterType = "residency";
        } else if (filter === "gender:male") {
            currentFilter = "gender:male";
            currentFilterType = "gender";
        } else if (filter === "gender:female") {
            currentFilter = "gender:female";
            currentFilterType = "gender";
        } else if (filter === "paid") {
            currentFilter = "status:paid";
            currentFilterType = "status";
        } else if (filter === "partially_paid") {
            currentFilter = "status:partially_paid";
            currentFilterType = "status";
        } else if (filter === "unpaid") {
            currentFilter = "status:unpaid";
            currentFilterType = "status";
        } else {
            searchInput.value = filter.charAt(0).toUpperCase() + filter.slice(1);
            currentFilter = searchInput.value;
            currentFilterType = "text";
        }
        renderTable();
    };

    // ============================================
    // RENDER TABLE - FIXED: Uses paid_till as source of truth
    // ============================================
    // ============================================
    // FILTER HEADING (display only - reflects existing filter state)
    // ============================================
    function updateFilterHeading(count) {
        const box = document.getElementById("tenantFilterHeading");
        if (!box) return;
        const esc = (v) => String(v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
        const tags = [];
        if (currentPgFilter !== "all") {
            const sel = document.getElementById("pgFilter");
            const name = sel && sel.selectedOptions[0] ? sel.selectedOptions[0].textContent : "Selected";
            tags.push({ icon: "bi-building", text: "PG: " + name, cls: "" });
        }
        const map = {
            "gender:male": ["bi-gender-male", "Male", "tag-info"],
            "gender:female": ["bi-gender-female", "Female", "tag-info"],
            "residency:national": ["bi-flag-fill", "National", "tag-info"],
            "residency:international": ["bi-globe2", "International", "tag-info"],
            "status:paid": ["bi-check-circle", "Status: Paid", "tag-green"],
            "status:partially_paid": ["bi-hourglass-split", "Status: Partially Paid", "tag-amber"],
            "status:unpaid": ["bi-exclamation-circle", "Status: Unpaid", "tag-red"]
        };
        if (currentFilterType === "efrro") tags.push({ icon: "bi-clock-history", text: "e-FRRO Expiring / Expired", cls: "tag-red" });
        else if (map[currentFilter]) tags.push({ icon: map[currentFilter][0], text: map[currentFilter][1], cls: map[currentFilter][2] });
        else if (currentDocFilter === "pending") tags.push({ icon: "bi-file-earmark-text", text: "Pending Docs", cls: "tag-amber" });
        {
            const q = document.getElementById("tenantSearch")?.value?.trim();
            if (q) tags.push({ icon: "bi-search", text: 'Search: ' + q, cls: "" });
        }
        if (!tags.length) { box.classList.add("d-none"); box.innerHTML = ""; return; }
        box.innerHTML = `<h6 class="fh-title">Showing Tenants</h6>
            <div class="fh-chips">${tags.map(t => `<span class="filter-tag ${t.cls}"><i class="bi ${t.icon}"></i>${esc(t.text)}</span>`).join("")}</div>
            <span class="fh-count ms-auto">${count} Tenant${count === 1 ? "" : "s"}</span>`;
        box.classList.remove("d-none");
    }

    function renderTable() {
        let tenants = allTenants || [];
        const searchInput = document.getElementById("tenantSearch");
        const searchVal = searchInput?.value?.trim().toLowerCase() || "";

        if (currentPgFilter !== "all") {
            tenants = tenants.filter(t => t.pg_id === parseInt(currentPgFilter));
        }

        if (currentFilterType === "gender") {
            if (currentFilter === "gender:male") {
                tenants = tenants.filter(t => t.gender === 'male');
            } else if (currentFilter === "gender:female") {
                tenants = tenants.filter(t => t.gender === 'female');
            }
        } else if (currentFilterType === "residency") {
            if (currentFilter === "residency:national") {
                tenants = tenants.filter(t => t.residency === 'national');
            } else if (currentFilter === "residency:international") {
                tenants = tenants.filter(t => t.residency === 'international');
            }
        } else if (currentFilterType === "status") {
            const getBillStatus = (tenant) => {
                const status = String(tenant?.bill_status || '').toLowerCase().trim();
                if (status === 'paid' || status === 'partially_paid' || status === 'unpaid' || status === 'delayed' || status === 'overdue') {
                    return status;
                }
                if (tenant?.paid_from && tenant?.paid_till) {
                    const today = new Date();
                    const paidTill = new Date(tenant.paid_till);
                    if (paidTill >= today) return 'paid';
                    if (Number(tenant?.total_paid_amount || 0) > 0) return 'partially_paid';
                }
                return 'unpaid';
            };
            if (currentFilter === "status:paid") {
                tenants = tenants.filter(t => getBillStatus(t) === 'paid');
            } else if (currentFilter === "status:partially_paid") {
                tenants = tenants.filter(t => getBillStatus(t) === 'partially_paid');
            } else if (currentFilter === "status:unpaid") {
                tenants = tenants.filter(t => ['unpaid', 'delayed', 'overdue'].includes(getBillStatus(t)));
            }
        } else if (currentFilterType === "efrro") {
            tenants = tenants.filter(t => {
                if (t.residency !== 'international' || !t.efrro_till) return false;
                const today = new Date();
                const expiryDate = new Date(t.efrro_till);
                const diffDays = Math.ceil((expiryDate - today) / (1000 * 60 * 60 * 24));
                return diffDays <= 30;
            });
        } else if (currentDocFilter === "pending") {
            // Filter tenants that are missing required documents
            tenants = tenants.filter(t => {
                if (documentStatusCache[t.id] !== undefined) {
                    return documentStatusCache[t.id] === false; // Missing documents
                }
                // If not checked yet, include them (will be filtered out once cache is populated)
                return true;
            });
        }

        if (searchVal) {
            if (searchVal === "__efrro_expiring__") {
                tenants = tenants.filter(t => {
                    if (t.residency !== 'international' || !t.efrro_till) return false;
                    const today = new Date();
                    const expiryDate = new Date(t.efrro_till);
                    const diffDays = Math.ceil((expiryDate - today) / (1000 * 60 * 60 * 24));
                    return diffDays <= 30;
                });
            } else if (searchVal === "residency:national") {
                tenants = tenants.filter(t => t.residency === 'national');
            } else if (searchVal === "residency:international") {
                tenants = tenants.filter(t => t.residency === 'international');
            } else if (searchVal === "gender:male") {
                tenants = tenants.filter(t => t.gender === 'male');
            } else if (searchVal === "gender:female") {
                tenants = tenants.filter(t => t.gender === 'female');
            } else if (searchVal === "status:paid") {
                tenants = tenants.filter(t => String(t.bill_status || '').toLowerCase() === 'paid');
            } else if (searchVal === "status:partially_paid") {
                tenants = tenants.filter(t => String(t.bill_status || '').toLowerCase() === 'partially_paid');
            } else if (searchVal === "status:unpaid") {
                tenants = tenants.filter(t => ['unpaid', 'delayed', 'overdue'].includes(String(t.bill_status || '').toLowerCase()));
            } else {
                const prep = LKSearch.prepare(searchVal);
                tenants = tenants.filter(t => LKSearch.matches(prep, [t.full_name, t.email, t.phone, t.room_number, t.pg_name,
                    t.nationality, t.rent, t.gender, t.residency, String(t.bill_status || '').replace(/_/g, ' ')]));
            }
        }

        const tbody = document.getElementById("tenantsTbody");
        if (!tbody) return;

        updateFilterHeading(tenants.length);
        window.__tenantsShown = tenants;

        if (tenants.length === 0) {
            tbody.innerHTML = '';
            document.getElementById("tenantsEmpty").classList.remove("d-none");
            return;
        }
        document.getElementById("tenantsEmpty").classList.add("d-none");

        tbody.innerHTML = tenants.map(t => {
            // BILL STATUS comes from the backend bill/group calculation.
            // Never derive the Bill Status badge from tenant payment dates:
            // payment dates are tenant-level metadata, while a grouped bill is
            // shared by every member.
            let status = String(t.bill_status || '').toLowerCase().trim();
            if (!['paid', 'partially_paid', 'unpaid', 'delayed', 'overdue'].includes(status)) {
                if (t.paid_from && t.paid_till) {
                    const today = new Date();
                    const paidTill = new Date(t.paid_till);
                    status = paidTill >= today ? 'paid' : (Number(t.total_paid_amount || 0) > 0 ? 'partially_paid' : 'unpaid');
                } else {
                    status = 'unpaid';
                }
            }
            let statusLabel = status === 'paid' ? 'Paid' : status === 'partially_paid' ? 'Partial' : 'Unpaid';
            let statusChip = status === 'paid' ? 'chip-green' : status === 'partially_paid' ? 'chip-amber' : 'chip-red';
            
            const efrroStatus = getEFRROStatus(t);
            const arrivalDate = t.arrival_date ? formatDate(t.arrival_date) : "—";

            // App status from merged activity-logs data (existing endpoint)
            let appChip = '<span class="chip chip-gray">—</span>';
            if (t._app_status) {
                const _pl = LKApp.phones({ platforms: (t._app_platforms || []).join(','), platform: t._app_platform });
                const _plIcons = _pl.map(p => `<i class="bi ${LKApp.phone(p).icon}" title="${LKApp.phone(p).label}${t._app_version ? ' · v' + LKUI.esc(t._app_version) : ''}"></i>`).join(' ');
                appChip = LKApp.chip(t._app_status) + (_plIcons ? ` <span class="cs-sub">${_plIcons}</span>` : '');
            }
            let lastAct = '—';
            if (t._last_app_activity) {
                try {
                    lastAct = formatDateTime(t._last_app_activity);
                } catch (_) {
                    lastAct = String(t._last_app_activity);
                }
            }

            const X = LKUI.esc;
            const initials = String(t.full_name || '?').trim().split(/\s+/).slice(0, 2).map(w => w[0] || '').join('').toUpperCase() || '?';
            const phone = ((t.country_code || '') + ' ' + (t.phone || '')).trim();
            const agree = t.agreement_status === 'accepted' ? '<span class="chip chip-green" title="Agreement accepted"><i class="bi bi-file-earmark-check"></i>Agreement</span>'
                : t.agreement_status === 'pending' ? '<span class="chip chip-red" title="Agreement not accepted yet"><i class="bi bi-file-earmark-x"></i>Agreement</span>' : '';
            const efrroChip = t.residency === 'international' ? efrroStatus : '';
            const stayBits = [t.room_number ? `Room ${X(t.room_number)}` : null, t.period_of_stay ? `${t.period_of_stay} month${Number(t.period_of_stay) === 1 ? '' : 's'}` : null].filter(Boolean).join(' · ');
            const acts = [
                canViewTenants ? { icon: 'bi-eye', label: 'View', tone: 'view', primary: true, attrs: `onclick="viewTenant('${X(t.id)}')"` } : null,
                { icon: 'bi-receipt', label: 'Bills', tone: 'doc', primary: true, href: `bills.html?q=${encodeURIComponent(t.full_name || '')}` },
                canEditTenants ? { icon: 'bi-pencil', label: 'Edit', tone: 'edit', primary: true, attrs: `onclick="editTenant('${X(t.id)}')"` } : null,
                canViewTenants ? { icon: 'bi-cash-coin', label: 'Rent payments', tone: 'doc', attrs: `onclick="openTenantPayments('${X(t.id)}')"` } : null,
                Permissions.canView('receipts') ? { icon: 'bi-receipt-cutoff', label: 'Create receipt', tone: 'doc', href: `receipts.html?tenant=${encodeURIComponent(t.id)}` } : null,
                t.agreement_status === 'accepted' ? { icon: 'bi-file-earmark-pdf', label: 'Agreement PDF', tone: 'doc', attrs: `onclick="downloadTenantAgreement('${X(t.id)}')"` } : null,
                window.LK_IS_SUPER_ADMIN ? { icon: 'bi-key', label: 'Reset password', tone: 'sec', attrs: `onclick="resetTenantPassword('${X(t.id)}')"` } : null,
                canEditTenants ? (Number(t.is_blocked) === 1
                    ? { icon: 'bi-unlock', label: 'Unblock tenant', tone: 'warn', attrs: `onclick="unblockTenant('${X(t.id)}')"` }
                    : { icon: 'bi-slash-circle', label: 'Block tenant', tone: 'warn', attrs: `onclick="blockTenant('${X(t.id)}')"` }) : null,
                canDeleteTenants || window.LK_IS_SUPER_ADMIN ? { divider: true } : null,
                // Normal checkouts are requested by the tenant and approved in Checkouts; this is the super-admin override.
                window.LK_IS_SUPER_ADMIN ? { icon: 'bi-box-arrow-right', label: 'Check out (override)', tone: 'danger', attrs: `onclick="checkoutTenant('${X(t.id)}')"` } : null,
                canDeleteTenants ? { icon: 'bi-archive', label: 'Archive', tone: 'danger', attrs: `onclick="archiveTenant('${X(t.id)}')"` } : null
            ];
            return `
            <tr data-id="${X(t.id)}">
                <td data-label="Tenant">
                    <div class="person">
                        <span class="avatar-circle" aria-hidden="true">${X(initials)}</span>
                        <div class="person-body cell-stack">
                            <span class="cs-main"><span class="name-link" onclick="openDocs('${X(t.id)}')">${X(t.full_name) || '—'}</span>${Number(t.is_blocked) === 1 ? ` <span class="chip chip-red" title="${X(t.block_reason || '')}"><i class="bi bi-slash-circle"></i>Blocked</span>` : ''}</span>
                            <span class="cs-sub ellip" title="${X(t.email || '')}"><i class="bi bi-envelope"></i> ${X(t.email) || '—'}</span>
                            <span class="cs-sub"><i class="bi bi-telephone"></i> ${X(phone) || '—'}</span>
                            ${(t.gender || t.nationality) ? `<span class="cs-sub"><i class="bi bi-person-vcard"></i> ${X(t.gender ? String(t.gender).charAt(0).toUpperCase() + String(t.gender).slice(1) : '')}${t.gender && t.nationality ? ' · ' : ''}${X(t.nationality || '')}</span>` : ''}
                        </div>
                    </div>
                </td>
                <td data-label="Stay"><div class="cell-stack">
                    <span class="cs-main">${X(t.pg_name) || '—'}</span>
                    <span class="cs-sub">${stayBits || '—'}</span>
                    <span class="cs-sub">${t.arrival_date ? `Arrived ${arrivalDate}` : ''}${t.payment_date ? `${t.arrival_date ? ' · ' : ''}Rent due day ${X(t.payment_date)}` : ''}</span>
                </div></td>
                <td data-label="Rent &amp; security"><dl class="mini-kv mb-0"><dt>Room rent</dt><dd>${fmtINR(t.rent || 0)}</dd><dt>Room security</dt><dd>${fmtINR(t.security_fee || 0)}${securityReturned(t) ? ' <span class="text-muted-soft">(returned)</span>' : ''}</dd></dl></td>
                <td data-label="Status"><div class="cell-stack"><div class="cell-chips"><span class="chip ${statusChip}">${statusLabel}</span>${agree}${efrroChip}</div></div></td>
                <td data-label="App"><div class="cell-stack"><div class="cell-chips">${appChip}</div><span class="cs-sub">${LKUI.seen(t._last_app_activity, { never: 'No app activity' })}</span></div></td>
                <td class="text-end col-actions" data-label="Actions" data-lk-acts="1">${LKUI.actions(acts)}</td>
            </tr>`;
        }).join("");
    }

    function getEFRROStatus(tenant) {
        if (tenant.residency !== 'international') {
            return `<span class="chip chip-gray">N/A</span>`;
        }
        if (!tenant.efrro_till) {
            return `<span class="chip chip-efrro-none">Not Set</span>`;
        }
        const today = new Date();
        const expiryDate = new Date(tenant.efrro_till);
        const diffDays = Math.ceil((expiryDate - today) / (1000 * 60 * 60 * 24));
        if (diffDays < 0) {
            return `<span class="chip chip-efrro-expired">Expired</span>`;
        } else if (diffDays <= 7) {
            return `<span class="chip chip-efrro-urgent">⚠️ ${diffDays} days</span>`;
        } else if (diffDays <= 14) {
            return `<span class="chip chip-efrro-soon">${diffDays} days</span>`;
        } else if (diffDays <= 30) {
            return `<span class="chip chip-efrro-upcoming">${diffDays} days</span>`;
        } else {
            return `<span class="chip chip-efrro-valid">${diffDays} days</span>`;
        }
    }

    function populatePgFilter() {
        const select = document.getElementById("pgFilter");
        if (!select) return;

        API.pgs.getAll()
            .then(res => {
                if (res.success) {
                    let options = `<option value="all">All PGs</option>`;
                    res.data.forEach(pg => {
                        const selected = currentPgFilter === String(pg.id) ? "selected" : "";
                        options += `<option value="${pg.id}" ${selected}>${lkEsc(pg.name)}</option>`;
                    });
                    select.innerHTML = options;
                }
            })
            .catch(() => {
                select.innerHTML = `<option value="all">All PGs</option>`;
            });
    }

    // ============================================
    // EVENT LISTENERS
    // ============================================
    document.getElementById("pgFilter")?.addEventListener("change", function() {
        currentPgFilter = this.value;
        renderTable();
    });

    // Typing now narrows the CURRENT view (PG, status, gender, pending docs...) instead of wiping those filters.
    LKSearch.bind(document.getElementById("tenantSearch"), () => {
        if (currentFilterType === "text") { currentFilterType = ""; currentFilter = ""; }
        renderTable();
    });

    // ============================================
    // PENDING DOCUMENTS FILTER
    // ============================================
    document.getElementById("pendingDocsFilter")?.addEventListener("click", async function() {
        const btn = this;
        const isActive = btn.classList.contains('active');
        
        if (isActive) {
            btn.classList.remove('active');
            currentDocFilter = "all";
            // Clear search input if it was set by this filter
            renderTable();
            return;
        }
        
        // If document cache is not loaded, load it now
        if (!documentCacheLoadComplete && !isDocumentCacheLoading) {
            showToast("Checking document status for all tenants...", "info");
            await preloadDocumentStatus(allTenants);
        }
        
        btn.classList.add('active');
        currentDocFilter = "pending";
        
        // Clear search input when applying this filter
        const searchInput = document.getElementById("tenantSearch");
        if (searchInput) {
            searchInput.value = "";
        }
        currentFilterType = "";
        currentFilter = "";
        
        renderTable();
        
        // Show count
        const pendingCount = allTenants.filter(t => {
            if (documentStatusCache[t.id] !== undefined) {
                return documentStatusCache[t.id] === false;
            }
            return false;
        }).length;
        
        if (pendingCount === 0) {
            showToast("All tenants have their required documents uploaded. ✅", "success");
        } else {
            showToast(`Showing ${pendingCount} tenant(s) with pending documents.`, "info");
        }
    });

    // ============================================
    // PG AND ROOM LOADING
    // ============================================
    async function loadPgDropdown(selectId) {
        const select = document.getElementById(selectId);
        if (!select) return;
        try {
            const res = await API.pgs.getAll();
            if (res.success) {
                select.innerHTML = `<option value="">Choose PG...</option>` +
                    res.data.map(p => `<option value="${p.id}">${lkEsc(p.name)}</option>`).join("");
            }
        } catch (error) {
            select.innerHTML = `<option value="">Error loading PGs</option>`;
        }
    }

    // Rooms of the PG currently shown in the add-tenant form: room_number -> {id, capacity, occupied}
    let roomInfo = {};

    async function loadRoomDropdown(pgId, selectId, excludeRoom = null, includeFull = false, keepRoom = null) {
        const select = document.getElementById(selectId);
        if (!select || !pgId) {
            if (select) select.innerHTML = `<option value="">Select room...</option>`;
            if (selectId === "tRoom") { roomInfo = {}; refreshRoomCapacityInfo(); }
            return;
        }
        try {
            const res = await API.pgs.getById(pgId);
            if (res.success && res.data) {
                const pg = res.data;
                const all = pg.floors?.flatMap(f => f.rooms || []) || [];
                if (selectId === "tRoom") {
                    roomInfo = {};
                    all.forEach(r => { roomInfo[r.room_number] = { id: r.id, capacity: Number(r.capacity) || 0, occupied: Number(r.occupied_count) || 0, rent: Number(r.rent) || 0, security: r.security_fee === null || r.security_fee === undefined ? null : Number(r.security_fee) }; });
                }
                const shown = all.filter(r => includeFull || (r.occupied_count || 0) < r.capacity || r.room_number === excludeRoom);
                const selectedNo = keepRoom || excludeRoom;
                select.innerHTML = `<option value="">Select room...</option>` +
                    shown.map(r => {
                        const full = (r.occupied_count || 0) >= r.capacity;
                        return `<option value="${lkEsc(r.room_number)}" ${r.room_number === selectedNo ? 'selected' : ''}>${lkEsc(r.room_number)} (${r.occupied_count || 0}/${r.capacity}${full ? ', full' : ''})</option>`;
                    }).join("");
                if (selectId === "tRoom") refreshRoomCapacityInfo();
            }
        } catch (error) {
            select.innerHTML = `<option value="">Error loading rooms</option>`;
        }
    }

    // Shows "Room 101 allows 2 tenants · 1 living there · 1 free" + keeps the "sharing" box within what is free.
    function refreshRoomCapacityInfo() {
        const box = document.getElementById("roomCapacityInfo");
        const txt = document.getElementById("roomCapacityText");
        const num = document.getElementById("numTenants");
        const roomNo = document.getElementById("tRoom")?.value;
        const info = roomNo ? roomInfo[roomNo] : null;
        if (!box) return;
        if (!info) { box.classList.add("d-none"); if (num) num.max = 4; return; }
        const free = Math.max(0, info.capacity - info.occupied);
        const pl = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
        txt.innerHTML = `Room <strong>${lkEsc(roomNo)}</strong> allows <strong>${pl(info.capacity, 'tenant')}</strong> · ${info.occupied} living there · <strong class="${free ? '' : 'text-danger'}">${free} free</strong>`;
        box.classList.remove("d-none");
        if (num) {
            num.max = Math.max(1, free);
            if ((parseInt(num.value) || 1) > Math.max(1, free)) num.value = Math.max(1, free);
        }
    }

    // The server keeps security_deposit = what is still held, so 0 with a fee on record means returned.
    const securityReturned = (t) => Number(t.security_fee) > 0 && t.security_deposit !== null && t.security_deposit !== undefined && Number(t.security_deposit) === 0;

    // ---- Rent & security belong to the room ----
    let editOriginalRoom = null; // room the edited tenant already lives in

    /** How many people share the selected room once this form is saved. */
    function sharersAfterSave() {
        const roomNo = document.getElementById("tRoom")?.value;
        const info = roomNo ? roomInfo[roomNo] : null;
        const forms = document.querySelectorAll('.tenant-entry').length || 1;
        if (document.getElementById("editMode")?.value === "true") {
            return Math.max(1, (info?.occupied || 0) + (roomNo === editOriginalRoom ? 0 : 1));
        }
        return Math.max(1, (info?.occupied || 0) + forms);
    }

    /** Refresh each tenant's suggested share (never overwrites an amount the admin typed). */
    function refreshRoomShares() {
        const n = sharersAfterSave();
        const shared = sharedStay();
        if (!shared) return;
        const rent = Number(shared.querySelector('.tenant-rent')?.value) || 0;
        const share = rent ? (Math.floor(rent * 100 / n) / 100).toString() : '';
        document.querySelectorAll('#tenantEntriesContainer .tenant-collected').forEach(c => { if (!c.dataset.touched) c.value = share; });
        const note = shared.querySelector('.tenant-room-note');
        if (note) note.innerHTML = `<i class="bi bi-people me-1"></i>Rent and security are the room's and apply to everyone in it; the security is not charged per person. ${n > 1 ? `Shared by ${n}: a split bill charges <strong>${fmtINR(rent / n)}</strong> rent each.` : 'Only one person: the bill charges the full room rent.'}`;
    }

    /** Copy the selected room's saved rent & security into every tenant form. */
    function fillRoomTerms() {
        const info = roomInfo[document.getElementById("tRoom")?.value];
        if (!info) return;
        const shared = sharedStay();
        if (!shared) return;
        const rent = shared.querySelector('.tenant-rent');
        const security = shared.querySelector('.tenant-security-fee');
        if (rent) rent.value = info.rent ?? '';
        if (security) {
            security.value = info.security ?? '';
            security.readOnly = false;
            const help = shared.querySelector('.tenant-security-help');
            if (help) help.textContent = 'One amount for the whole room. Paid once, returned once at checkout.';
        }
        refreshRoomShares();
    }

    document.getElementById("tRoom")?.addEventListener("change", () => { refreshRoomCapacityInfo(); fillRoomTerms(); });

    // Typing the room rent/security in one form updates it in all of them.
    document.getElementById("tenantEntriesContainer")?.addEventListener("input", function (ev) {
        const el = ev.target;
        for (const cls of ['tenant-rent', 'tenant-security-fee']) {
            if (el.classList.contains(cls)) {
                this.querySelectorAll('.' + cls).forEach(o => { if (o !== el) o.value = el.value; });
                refreshRoomShares();
            }
        }
        if (el.classList.contains('tenant-collected')) el.dataset.touched = el.value === '' ? '' : '1';
    });

    // Admin can raise (or lower, never below the people already living there) the number of tenants a room allows.
    document.getElementById("editRoomCapacityBtn")?.addEventListener("click", async function () {
        const roomNo = document.getElementById("tRoom").value;
        const pgId = document.getElementById("tPg").value;
        const info = roomInfo[roomNo];
        if (!roomNo || !info) { showToast("Please select a room first.", "warning"); return; }
        const val = await LKUI.prompt({
            title: `Tenants allowed in room ${roomNo}`,
            body: `${info.occupied} tenant${info.occupied === 1 ? '' : 's'} currently live in this room. This changes the room's limit everywhere (PG management included).`,
            label: 'Number of tenants allowed', value: String(info.capacity), placeholder: 'e.g. 3', confirmText: 'Save'
        });
        if (val === null || val === undefined) return;
        const n = parseInt(String(val).trim(), 10);
        if (!Number.isInteger(n) || n < 1 || n > 10) { showToast("Enter a whole number from 1 to 10.", "warning"); return; }
        if (n === info.capacity) return;
        const btn = this; btn.disabled = true;
        try {
            const r = await API.pgs.updateRoomCapacity(info.id, n);
            if (!r.success) throw new Error(r.message || "Could not update the room");
            showToast(r.message || "Room updated", "success");
            await loadRoomDropdown(pgId, "tRoom", null, true, roomNo);
        } catch (e) { showToast(e.message || "Could not update the room", "danger"); }
        finally { btn.disabled = false; }
    });

    async function getRoomIdByNumber(pgId, roomNumber) {
        try {
            const res = await API.pgs.getById(pgId);
            if (res.success && res.data) {
                const pg = res.data;
                const floors = pg.floors || [];
                for (const floor of floors) {
                    const rooms = floor.rooms || [];
                    for (const room of rooms) {
                        if (room.room_number === roomNumber) {
                            return room.id;
                        }
                    }
                }
            }
            const tenants = allTenants || [];
            const matched = tenants.find(t => t.pg_id === parseInt(pgId) && t.room_number === roomNumber);
            if (matched && matched.room_id) {
                return matched.room_id;
            }
            return null;
        } catch (error) {
            return null;
        }
    }

    // ============================================
    // TENANT MODAL
    // ============================================
    const tenantModal = new bootstrap.Modal(document.getElementById("addTenantModal"));

    let guestNationalityDropdown = null;
    let guestCodeDropdown = null;

    function initGuestDropdowns() {
        guestNationalityDropdown = createSearchableDropdown(
            NATIONALITIES,
            'guestNationalityDropdown',
            'tGuestNationality',
            'guestNationalitySearch',
            'guestNationalityOptions'
        );

        guestCodeDropdown = createSearchableDropdown(
            COUNTRY_CODES_DISPLAY,
            'guestCodeDropdown',
            'tGuestCode',
            'guestCodeSearch',
            'guestCodeOptions',
            'display'
        );
    }

    function initTenantEntryDropdowns(entry) {
        const natContainer = entry.querySelector('.tenant-nationality-dropdown');
        if (natContainer) {
            const searchInput = natContainer.querySelector('.tenant-nationality-search');
            const hiddenInput = natContainer.querySelector('.tenant-nationality');
            const optionsContainer = natContainer.querySelector('.tenant-nationality-options');

            if (searchInput && hiddenInput && optionsContainer) {
                createSearchableDropdownForElement(
                    NATIONALITIES,
                    natContainer,
                    hiddenInput,
                    searchInput,
                    optionsContainer
                );
            }
        }

        const codeContainer = entry.querySelector('.tenant-code-dropdown');
        if (codeContainer) {
            const searchInput = codeContainer.querySelector('.tenant-code-search');
            const hiddenInput = codeContainer.querySelector('.tenant-code');
            const optionsContainer = codeContainer.querySelector('.tenant-code-options');

            if (searchInput && hiddenInput && optionsContainer) {
                createSearchableDropdownForElement(
                    COUNTRY_CODES_DISPLAY,
                    codeContainer,
                    hiddenInput,
                    searchInput,
                    optionsContainer,
                    'display'
                );
            }
        }
    }

    // ============================================
    // ADD/EDIT TENANT MODAL CONTROL
    // ============================================
    const addTenantBtn = document.querySelector('[data-bs-target="#addTenantModal"]');
    if (addTenantBtn) {
        addTenantBtn.style.display = canAddTenants ? '' : 'none';
    }

    // Single place that prepares the "Add Tenant" modal. Used by BOTH the button click
    // and the dashboard/search deep link (?new=1), so PGs + rooms always load.
    function prepareAddTenantModal() {
        document.getElementById("tenantModalTitle").textContent = "Add New Tenant";
        document.getElementById("tenantForm").reset();
        document.getElementById("tenantId").value = "";
        document.getElementById("editMode").value = "false";
        isEditMode = false;
        editingTenantId = null;
        document.getElementById("tenantEntriesContainer").innerHTML = "";
        const roomSel = document.getElementById("tRoom");
        if (roomSel) roomSel.innerHTML = `<option value="">Select room...</option>`;
        loadPgDropdown("tPg");
        document.getElementById("tRole").value = "Tenant";
        toggleRoleFields();
        document.getElementById("numTenants").value = 1; try { refreshRoomCapacityInfo(); } catch (_) {}
        initGuestDropdowns();
    }
    window.LK_prepareAddTenantModal = prepareAddTenantModal;

    document.querySelector('[data-bs-target="#addTenantModal"]')?.addEventListener("click", prepareAddTenantModal);

    function toggleRoleFields() {
        const role = document.getElementById("tRole").value;
        const isGuest = role === "Guest";
        document.getElementById("guestFields").classList.toggle("d-none", !isGuest);
        document.getElementById("tenantFields").classList.toggle("d-none", isGuest);
        if (isGuest) {
            document.getElementById("tenantEntriesContainer").innerHTML = "";
        }
    }

    document.getElementById("tRole").addEventListener("change", toggleRoleFields);

    document.getElementById("tPg")?.addEventListener("change", function() {
        const pgId = this.value;
        if (pgId) {
            loadRoomDropdown(pgId, "tRoom", null, true);
        } else {
            document.getElementById("tRoom").innerHTML = `<option value="">Select room...</option>`;
        }
    });

    document.getElementById("generateTenantFields")?.addEventListener("click", function() {
        const numTenants = parseInt(document.getElementById("numTenants").value) || 1;
        const roomNo = document.getElementById("tRoom").value;
        const pgId = document.getElementById("tPg").value;
        if (!pgId) {
            showToast("Please select a PG first.", "warning");
            return;
        }
        if (!roomNo) {
            showToast("Please select a room first.", "warning");
            return;
        }
        generateTenantEntries(numTenants);
        fillRoomTerms();
    });

    // "Rent was collected at move-in" toggles the paid-from / paid-till fields (add mode only).
    document.getElementById("tenantEntriesContainer")?.addEventListener("change", function (ev) {
        const toggle = ev.target.closest && ev.target.closest(".tenant-own-toggle");
        if (toggle) {
            const entry = toggle.closest(".tenant-entry");
            const own = entry.querySelector(".tenant-own-stay");
            if (toggle.checked) {
                // Start from the shared values, so only what differs needs changing.
                OWN_STAY_FIELDS.forEach(sel => {
                    const from = sharedStay().querySelector(sel), to = own.querySelector(sel);
                    if (from.type === 'checkbox') { to.checked = from.checked; to.dispatchEvent(new Event('change', { bubbles: true })); }
                    else { to.value = from.value; to.dataset.touched = from.dataset.touched || ''; }
                });
            }
            own.classList.toggle("d-none", !toggle.checked);
            return;
        }
        const box = ev.target.closest && ev.target.closest(".tenant-rent-collected");
        if (!box) return;
        const entry = box.closest(".stay-block");
        entry.querySelector(".tenant-paid-fields")?.classList.toggle("d-none", !box.checked);
        entry.querySelector(".tenant-paid-off")?.classList.toggle("d-none", box.checked);
    });

    // Rent, security and due day belong to the room. These may differ for one tenant when needed.
    const OWN_STAY_FIELDS = ['.tenant-period-of-stay', '.tenant-arrival-date', '.tenant-rent-collected', '.tenant-collected', '.tenant-paid-from', '.tenant-paid-till'];

    const sharedStay = () => document.getElementById("sharedStay");
    const hasOwnStay = (entry) => !!entry?.querySelector('.tenant-own-toggle')?.checked;

    /** The field that applies to this tenant: their own when "different" is ticked, else the shared one. */
    function stayField(entry, sel) {
        const own = hasOwnStay(entry) && OWN_STAY_FIELDS.includes(sel);
        return (own ? entry.querySelector('.tenant-own-stay') : sharedStay())?.querySelector(sel) || null;
    }

    /** Headings and hints that depend on how many tenants are being added. */
    function refreshStayLayout() {
        const entries = document.querySelectorAll('.tenant-entry');
        const shared = sharedStay();
        if (!shared) return;
        const many = entries.length > 1;
        const set = (sel, text) => { const el = shared.querySelector(sel); if (el) el.textContent = text; };
        set('.stay-scope', many ? `Fill once. Applies to all ${entries.length} tenants.` : '');
        set('.tenant-collected-label', many ? 'Rent collected from each tenant (₹)' : 'Rent collected (₹)');
        set('.tenant-collected-hint', many ? '(records one rent payment per tenant)' : '(records one rent payment)');
        entries.forEach((entry, idx) => {
            entry.querySelector('.tenant-entry-number').textContent = `Tenant #${idx + 1}`;
            entry.querySelector('.btn-remove-tenant').classList.toggle('d-none', !many);
            const toggle = entry.querySelector('.tenant-own-toggle');
            if (!many) toggle.checked = false;
            entry.querySelector('.tenant-own-wrap').classList.toggle('d-none', !many);
            entry.querySelector('.tenant-own-stay').classList.toggle('d-none', !toggle.checked);
        });
    }

    function generateTenantEntries(num) {
        const container = document.getElementById("tenantEntriesContainer");
        const monthOptions = `<option value="">Select months...</option>${Array.from({length: 12}, (_, m) => `<option value="${m + 1}">${m + 1} Month${m === 0 ? '' : 's'}</option>`).join('')}`;
        container.innerHTML = `
            <div class="stay-shared stay-block" id="sharedStay">
                <div class="row g-3">
                    <div class="col-12"><div class="fs-sub"><i class="bi bi-wallet2"></i>Stay &amp; payment<span class="stay-scope ms-auto text-muted-soft fw-normal small"></span></div></div>
                    <div class="col-md-3">
                        <label class="form-label">Period of stay <span class="text-danger">*</span></label>
                        <select class="form-select tenant-period-of-stay" required>${monthOptions}</select>
                    </div>
                    <div class="col-md-3">
                        <label class="form-label">Room rent (₹ / month)</label>
                        <input type="number" min="0" step="any" inputmode="decimal" class="form-control tenant-rent" placeholder="11000">
                        <div class="form-text">For the whole room</div>
                    </div>
                    <div class="col-md-3">
                        <label class="form-label">Room security (₹)</label>
                        <input type="number" min="0" step="any" inputmode="decimal" class="form-control tenant-security-fee" placeholder="5000">
                        <div class="form-text tenant-security-help">One amount for the whole room. Paid once, returned once at checkout.</div>
                    </div>
                    <div class="col-md-3">
                        <label class="form-label">Rent due day</label>
                        <input type="number" min="1" max="28" class="form-control tenant-payment-date" placeholder="5">
                        <div class="form-text">Day of month (1–28)</div>
                    </div>
                    <div class="col-md-4">
                        <label class="form-label">Arrival date</label>
                        <input type="date" class="form-control tenant-arrival-date">
                    </div>
                    <div class="col-12"><div class="form-text tenant-room-note"></div></div>
                    <div class="col-12 tenant-pay-add">
                        <div class="form-check mb-2">
                            <input class="form-check-input tenant-rent-collected" type="checkbox" id="rentCollectedShared" checked>
                            <label class="form-check-label" for="rentCollectedShared">Rent was collected at move-in <span class="text-muted-soft"><span class="tenant-collected-hint">(records one rent payment)</span></span></label>
                        </div>
                        <div class="row g-3 tenant-paid-fields">
                            <div class="col-md-4">
                                <label class="form-label"><span class="tenant-collected-label">Rent collected (₹)</span></label>
                                <input type="number" min="0" step="0.01" class="form-control tenant-collected">
                            </div>
                            <div class="col-md-4">
                                <label class="form-label">Paid from</label>
                                <input type="date" class="form-control tenant-paid-from">
                            </div>
                            <div class="col-md-4">
                                <label class="form-label">Paid till</label>
                                <input type="date" class="form-control tenant-paid-till">
                            </div>
                        </div>
                        <div class="form-text tenant-paid-off d-none"><i class="bi bi-info-circle me-1"></i>No payment will be recorded. You can record the rent later from <strong>Rent payments</strong>.</div>
                    </div>
                    <div class="col-12 tenant-pay-edit d-none"><div class="section-card py-2 px-3 tenant-pay-panel"></div></div>
                </div>
            </div>`;
        for (let i = 0; i < num; i++) {
            container.innerHTML += `
            <div class="tenant-entry" data-index="${i}">
                <div class="d-flex align-items-center justify-content-between mb-2">
                    <div class="tenant-entry-number">Tenant #${i + 1}</div>
                    <button type="button" class="btn-remove-tenant" onclick="removeTenantEntry(this)"><i class="bi bi-x-circle me-1"></i>Remove</button>
                </div>
                <div class="row g-3">
                    <div class="col-12"><div class="fs-sub"><i class="bi bi-person"></i>Personal details</div></div>
                    <div class="col-md-6">
                        <label class="form-label">Full name <span class="text-danger">*</span></label>
                        <input type="text" class="form-control tenant-name" required placeholder="As on ID">
                    </div>
                    <div class="col-md-6">
                        <label class="form-label">Email <span class="text-danger">*</span></label>
                        <input type="email" class="form-control tenant-email" required placeholder="name@example.com">
                        <div class="form-text">Login details and bills are sent here.</div>
                    </div>
                    <div class="col-md-4">
                        <label class="form-label">Residency <span class="text-danger">*</span></label>
                        <select class="form-select tenant-residency" required>
                            <option value="" selected disabled>Select residency...</option>
                            <option value="national">National</option>
                            <option value="international">International</option>
                        </select>
                    </div>
                    <div class="col-md-4">
                        <label class="form-label">Nationality <span class="text-danger">*</span></label>
                        <div class="searchable-dropdown tenant-nationality-dropdown">
                            <input type="text" class="dropdown-search tenant-nationality-search" placeholder="Search or select..." autocomplete="off">
                            <input type="hidden" class="tenant-nationality" value="">
                            <div class="dropdown-options tenant-nationality-options"></div>
                        </div>
                    </div>
                    <div class="col-md-4">
                        <label class="form-label">Gender</label>
                        <select class="form-select tenant-gender">
                            <option value="male">Male</option>
                            <option value="female">Female</option>
                            <option value="other">Other</option>
                        </select>
                    </div>

                    <div class="col-12"><div class="fs-sub"><i class="bi bi-telephone"></i>Contact</div></div>
                    <div class="col-md-3">
                        <label class="form-label">Country code</label>
                        <div class="searchable-dropdown tenant-code-dropdown">
                            <input type="text" class="dropdown-search tenant-code-search" placeholder="Code..." autocomplete="off">
                            <input type="hidden" class="tenant-code" value="+91">
                            <div class="dropdown-options tenant-code-options"></div>
                        </div>
                    </div>
                    <div class="col-md-3">
                        <label class="form-label">Phone</label>
                        <input type="text" class="form-control tenant-phone" inputmode="tel" placeholder="9876543210">
                    </div>
                    <div class="col-md-3">
                        <label class="form-label">Parent phone</label>
                        <input type="tel" class="form-control tenant-parent-phone" placeholder="+91 9876543210">
                    </div>
                    <div class="col-md-3 tenant-international-only d-none">
                        <label class="form-label">International phone</label>
                        <input type="text" class="form-control tenant-international-phone" placeholder="+1 234 567 8900">
                        <div class="form-text">The tenant\u2019s own second number, with country code (e.g. +255 712 345 678). Used if the main number has no WhatsApp. Never the parent\u2019s number.</div>
                    </div>

                    <div class="col-12"><div class="fs-sub"><i class="bi bi-person-vcard"></i>Identity &amp; compliance</div></div>
                    <div class="col-md-4 tenant-national-only">
                        <label class="form-label">Aadhaar ID</label>
                        <input type="text" class="form-control tenant-aadhaar" inputmode="numeric" placeholder="Aadhaar number">
                    </div>
                    <div class="col-md-4 tenant-national-only">
                        <label class="form-label">Parent Aadhaar</label>
                        <input type="text" class="form-control tenant-parent-aadhaar" inputmode="numeric" placeholder="Parent Aadhaar">
                    </div>
                    <div class="col-md-4 tenant-international-only">
                        <label class="form-label">C-Form number</label>
                        <input type="text" class="form-control tenant-cform" placeholder="C-Form number">
                    </div>
                    <div class="col-md-4 tenant-international-only">
                        <label class="form-label">e-FRRO from</label>
                        <input type="date" class="form-control tenant-efrro-from">
                    </div>
                    <div class="col-md-4 tenant-international-only">
                        <label class="form-label">e-FRRO till</label>
                        <input type="date" class="form-control tenant-efrro-till">
                    </div>
                    <div class="col-12 tenant-international-only tenant-efrro-source d-none"></div>
                    <div class="col-12 tenant-residency-hint"><div class="form-text"><i class="bi bi-info-circle me-1"></i>Choose a residency above to see the ID fields that apply.</div></div>
                    <div class="col-12">
                        <div class="doc-upload-container autofill-box">
                            <div class="d-flex flex-wrap align-items-center gap-2">
                                <button type="button" class="btn btn-outline-brand btn-sm btn-attach-doc"><i class="bi bi-magic me-1"></i>Auto-fill from a document</button>
                                <span class="text-muted-soft small">Add one or more documents (Form C, passport, Aadhaar, as photos or PDFs). Each one fills the fields that are still empty. They are read on your device and not stored.</span>
                            </div>
                            <input type="file" class="d-none doc-file-input" accept="image/*,.pdf" multiple>
                        </div>
                    </div>
                    <div class="col-12 tenant-own-wrap">
                        <div class="form-check">
                            <input class="form-check-input tenant-own-toggle" type="checkbox" id="ownStay${i}">
                            <label class="form-check-label" for="ownStay${i}">Different stay dates or rent payment for this tenant</label>
                        </div>
                    </div>
                    <div class="col-12 tenant-own-stay stay-block d-none">
                        <div class="row g-3">
                            <div class="col-md-4">
                                <label class="form-label">Period of stay <span class="text-danger">*</span></label>
                                <select class="form-select tenant-period-of-stay">${monthOptions}</select>
                            </div>
                    <div class="col-md-4">
                        <label class="form-label">Arrival date</label>
                        <input type="date" class="form-control tenant-arrival-date">
                    </div>
                            <div class="col-12">
                        <div class="form-check mb-2">
                            <input class="form-check-input tenant-rent-collected" type="checkbox" id="rentCollectedOwn${i}" checked>
                            <label class="form-check-label" for="rentCollectedOwn${i}">Rent was collected at move-in <span class="text-muted-soft">(records one rent payment)</span></label>
                        </div>
                        <div class="row g-3 tenant-paid-fields">
                            <div class="col-md-4">
                                <label class="form-label">Rent collected from this tenant (₹)</label>
                                <input type="number" min="0" step="0.01" class="form-control tenant-collected">
                            </div>
                            <div class="col-md-4">
                                <label class="form-label">Paid from</label>
                                <input type="date" class="form-control tenant-paid-from">
                            </div>
                            <div class="col-md-4">
                                <label class="form-label">Paid till</label>
                                <input type="date" class="form-control tenant-paid-till">
                            </div>
                        </div>
                        <div class="form-text tenant-paid-off d-none"><i class="bi bi-info-circle me-1"></i>No payment will be recorded. You can record the rent later from <strong>Rent payments</strong>.</div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>`;
        }

        refreshStayLayout();

        container.querySelectorAll('.tenant-entry').forEach(entry => {
            initTenantEntryDropdowns(entry);

            const dropBox = entry.querySelector('.autofill-box');
            if (dropBox) {
                ['dragenter', 'dragover'].forEach(ev => dropBox.addEventListener(ev, e => { e.preventDefault(); dropBox.classList.add('drag-over'); }));
                ['dragleave', 'drop'].forEach(ev => dropBox.addEventListener(ev, e => { e.preventDefault(); dropBox.classList.remove('drag-over'); }));
                dropBox.addEventListener('drop', e => { const f = [...(e.dataTransfer?.files || [])]; if (f.length) handleDocumentUpload(f, entry); });
            }
            const attachBtn = entry.querySelector('.btn-attach-doc');
            const fileInput = entry.querySelector('.doc-file-input');
            if (attachBtn && fileInput) {
                attachBtn.addEventListener('click', () => fileInput.click());
                fileInput.addEventListener('change', function() {
                    if (this.files.length > 0) {
                        handleDocumentUpload([...this.files], entry);
                    }
                });
            }
        });

        container.querySelectorAll('.tenant-residency').forEach(select => {
            select.addEventListener('change', function() {
                const entry = this.closest('.tenant-entry');
                const isNational = this.value === 'national';
                entry.querySelector('.tenant-residency-hint')?.classList.add('d-none');
                const natHidden = entry.querySelector('.tenant-nationality');
                const natSearch = entry.querySelector('.tenant-nationality-search');

                entry.querySelectorAll('.tenant-international-only').forEach(el => {
                    el.classList.toggle('d-none', isNational);
                });

                entry.querySelectorAll('.tenant-national-only').forEach(el => {
                    el.closest('.col-md-4')?.classList.toggle('d-none', !isNational);
                });

                if (isNational) {
                    if (natHidden && (!natHidden.value || natHidden.value === '')) {
                        natHidden.value = 'Indian';
                    }
                    if (natSearch && (!natSearch.value || natSearch.value === '')) {
                        natSearch.value = 'Indian';
                    }

                    const codeHidden = entry.querySelector('.tenant-code');
                    const codeSearch = entry.querySelector('.tenant-code-search');
                    if (codeHidden && (!codeHidden.value || codeHidden.value === '')) {
                        codeHidden.value = '+91';
                    }
                    if (codeSearch && (!codeSearch.value || codeSearch.value === '')) {
                        codeSearch.value = '+91';
                    }
                }
            });
        });
    }

    window.removeTenantEntry = function(btn) {
        const entry = btn.closest('.tenant-entry');
        if (entry && document.querySelectorAll('.tenant-entry').length > 1) {
            entry.remove();
            refreshStayLayout();
            refreshRoomShares();
        } else {
            showToast("At least one tenant is required.", "warning");
        }
    };

    // ============================================
    // TENANT FORM SUBMIT
    // ============================================
    document.getElementById("tenantForm").addEventListener("submit", async function(e) {
        e.preventDefault();
        const btn = this.querySelector('button[type="submit"]');
        LOADER.show(btn, 'Saving...');

        try {
            const role = document.getElementById("tRole").value;
            const isGuest = role === "Guest";

            if (isGuest) {
                const data = {
                    role: 'guest',
                    full_name: document.getElementById("tGuestName").value.trim(),
                    email: document.getElementById("tGuestEmail").value.trim(),
                    nationality: document.getElementById("tGuestNationality").value || "Indian",
                    country_code: document.getElementById("tGuestCode").value || "+91",
                    phone: document.getElementById("tGuestPhone").value.trim(),
                    gender: 'other'
                };
                
                if (!data.full_name || !data.email) {
                    showToast("Please fill in all guest details.", "warning");
                    LOADER.hide(btn);
                    return;
                }

                const res = await API.tenants.create(data);
                
                if (res.success) {
                    showToast(res.message || "Guest registered successfully.", "success");
                    tenantModal.hide();
                    loadTenants();
                } else {
                    showToast(res.message || "Failed to register guest.", "danger");
                }
                LOADER.hide(btn);
                return;
            }

            const pgId = document.getElementById("tPg").value;
            const roomNumber = document.getElementById("tRoom").value;
            const entries = document.querySelectorAll('.tenant-entry');

            if (!pgId || !roomNumber || entries.length === 0) {
                showToast("Please select PG, room and generate tenant fields.", "warning");
                LOADER.hide(btn);
                return;
            }

            const roomId = await getRoomIdByNumber(pgId, roomNumber);
            if (!roomId) {
                showToast("Room not found. Please select a valid room.", "danger");
                LOADER.hide(btn);
                return;
            }

            const editMode = document.getElementById("editMode").value === "true";
            const tenantId = document.getElementById("tenantId").value;

            let valid = true;
            const entriesData = [];

            const shared = sharedStay();
            entries.forEach((entry, idx) => {
                if (!valid) return; // one clear message at a time
                const where = hasOwnStay(entry) ? `for Tenant #${idx + 1}` : 'in Stay & payment';
                const name = entry.querySelector('.tenant-name').value.trim();
                const email = entry.querySelector('.tenant-email').value.trim();
                const nationality = entry.querySelector('.tenant-nationality').value.trim();
                const residency = entry.querySelector('.tenant-residency').value;
                const countryCode = entry.querySelector('.tenant-code').value.trim() || "+91";
                const phone = entry.querySelector('.tenant-phone').value.trim();
                const internationalPhone = entry.querySelector('.tenant-international-phone')?.value.trim() || '';
                const parentPhone = entry.querySelector('.tenant-parent-phone')?.value.trim() || '';
                const gender = entry.querySelector('.tenant-gender').value;
                const periodOfStay = parseInt(stayField(entry, '.tenant-period-of-stay').value, 10) || 0;
                const rent = parseFloat(shared.querySelector('.tenant-rent').value) || 0;
                const securityFee = parseFloat(shared.querySelector('.tenant-security-fee').value) || 0;
                const collected = stayField(entry, '.tenant-collected')?.value ?? '';
                const paymentDate = parseInt(shared.querySelector('.tenant-payment-date').value) || 1;
                const arrivalDate = stayField(entry, '.tenant-arrival-date').value;
                const rentCollected = stayField(entry, '.tenant-rent-collected')?.checked ?? true;
                const paidFrom = rentCollected ? stayField(entry, '.tenant-paid-from').value : '';
                const paidTill = rentCollected ? stayField(entry, '.tenant-paid-till').value : '';
                const aadhaarId = entry.querySelector('.tenant-aadhaar')?.value || '';
                const fatherAadhaarId = entry.querySelector('.tenant-parent-aadhaar')?.value || '';
                const cFormNumber = entry.querySelector('.tenant-cform')?.value || '';
                const efrroFrom = entry.querySelector('.tenant-efrro-from')?.value || '';
                const efrroTill = entry.querySelector('.tenant-efrro-till')?.value || '';

                if (!residency || !nationality) {
                    valid = false;
                    showToast(`Please select residency and nationality for Tenant #${idx + 1}.`, "warning");
                    return;
                }

                if (residency === 'national' && nationality !== 'Indian') {
                    valid = false;
                    showToast(`National tenant #${idx + 1} must have Indian nationality.`, "warning");
                    return;
                }
                if (residency === 'international' && nationality === 'Indian') {
                    valid = false;
                    showToast(`International tenant #${idx + 1} cannot have Indian nationality.`, "warning");
                    return;
                }

                if (!arrivalDate) {
                    valid = false;
                    showToast(`Please enter the Arrival date ${where}.`, "warning");
                    return;
                }
                if (!name || !email) {
                    valid = false;
                    showToast(`Please fill all required fields for Tenant #${idx + 1}.`, "warning");
                    return;
                }
                if (periodOfStay < 1 || periodOfStay > 12) {
                    valid = false;
                    showToast(`Please select a valid period of stay (1-12 months) ${where}.`, "warning");
                    return;
                }
                if (String(shared.querySelector('.tenant-rent').value).trim() === '' || rent < 0) {
                    valid = false;
                    showToast(`Please enter the Room rent (0 or more) in Stay & payment.`, "warning");
                    return;
                }
                if (!editMode && rentCollected && rent > 0 && !(Number(collected) > 0)) {
                    valid = false;
                    showToast(`Enter the rent collected ${where}, or untick "Rent was collected at move-in".`, "warning");
                    return;
                }
                // Move-in rent is only validated when creating (editing never touches payments).
                if (!editMode && rentCollected) {
                    if (!paidFrom || !paidTill) {
                        valid = false;
                        showToast(`Enter Paid from and Paid till ${where}, or untick "Rent was collected at move-in".`, "warning");
                        return;
                    }
                    if (paidTill < paidFrom) {
                        valid = false;
                        showToast(`Paid till must be on or after Paid from ${where}.`, "warning");
                        return;
                    }
                }

                entriesData.push({
                    full_name: name,
                    email: email,
                    nationality: nationality,
                    country_code: countryCode,
                    phone: phone,
                    international_phone: internationalPhone,
                    parent_phone: parentPhone,
                    gender: gender,
                    residency: residency,
                    aadhaar_id: aadhaarId || null,
                    father_aadhaar_id: fatherAadhaarId || null,
                    c_form_number: cFormNumber || null,
                    efrro_from: efrroFrom || null,
                    efrro_till: efrroTill || null,
                    rent: rent,
                    security_fee: securityFee,
                    rent_collected_amount: collected,
                    payment_date: paymentDate,
                    rent_collected: rentCollected,
                    paid_from: paidFrom || null,
                    paid_till: paidTill || null,
                    arrival_date: arrivalDate,
                    period_of_stay: periodOfStay
                });
            });

            if (!valid || entriesData.length === 0) {
                LOADER.hide(btn);
                return;
            }

            if (editMode && tenantId) {
                const data = entriesData[0];
                const payload = {
                    role: 'tenant',
                    full_name: data.full_name,
                    email: data.email,
                    nationality: data.nationality,
                    country_code: data.country_code,
                    phone: data.phone,
                    international_phone: data.international_phone,
                    parent_phone: data.parent_phone,
                    gender: data.gender,
                    pg_id: parseInt(pgId),
                    room_id: roomId,
                    residency: data.residency,
                    aadhaar_id: data.aadhaar_id,
                    father_aadhaar_id: data.father_aadhaar_id,
                    c_form_number: data.c_form_number,
                    efrro_from: data.efrro_from,
                    efrro_till: data.efrro_till,
                    rent: data.rent,
                    security_fee: data.security_fee,
                    payment_date: data.payment_date,
                    arrival_date: data.arrival_date,
                    period_of_stay: data.period_of_stay,
                    number_of_tenants: entriesData.length
                };
                if (document.querySelector('.tenant-efrro-from[data-locked]')) payload.efrro_locked = '1';

                // Payments are NOT part of a profile edit. Only when the admin ticked
                // "Also record a new rent payment now" is ONE new payment sent along (atomically).
                let newPayment = null;
                try {
                    newPayment = window.TenantPayments ? TenantPayments.collectNewPayment(document.querySelector('.tenant-pay-panel')) : null;
                } catch (payErr) {
                    showToast(payErr.message, "warning");
                    LOADER.hide(btn);
                    return;
                }
                if (newPayment) payload.new_payment = JSON.stringify(newPayment);

                let res;
                try {
                    res = await API.tenants.update(tenantId, payload);
                } catch (err) {
                    // The new payment overlaps an existing one: ask, then resend with the admin's confirmation.
                    if (newPayment && err && err.data && err.data.code === 'PERIOD_OVERLAP') {
                        const go = await LKUI.confirm({ title: 'This period overlaps another payment', body: err.message, tone: 'warn', confirmText: 'Save and record anyway', cancelText: 'Go back' });
                        if (!go) { LOADER.hide(btn); return; }
                        payload.new_payment = JSON.stringify({ ...newPayment, allow_overlap: true });
                        res = await API.tenants.update(tenantId, payload);
                    } else {
                        throw err;
                    }
                }
                if (res.success) {
                    showToast(res.message || "Tenant updated successfully.", "success");
                    tenantModal.hide();
                    loadTenants();
                } else {
                    showToast(res.message || "Failed to update tenant.", "danger");
                }
                LOADER.hide(btn);
                return;
            }

            let createdCount = 0;
            let errors = [];

            for (const data of entriesData) {
                const payload = {
                    role: 'tenant',
                    full_name: data.full_name,
                    email: data.email,
                    nationality: data.nationality,
                    country_code: data.country_code,
                    phone: data.phone,
                    international_phone: data.international_phone,
                    parent_phone: data.parent_phone,
                    gender: data.gender,
                    pg_id: parseInt(pgId),
                    room_id: roomId,
                    residency: data.residency,
                    aadhaar_id: data.aadhaar_id,
                    father_aadhaar_id: data.father_aadhaar_id,
                    c_form_number: data.c_form_number,
                    efrro_from: data.efrro_from,
                    efrro_till: data.efrro_till,
                    rent: data.rent,
                    security_fee: data.security_fee,
                    rent_collected_amount: data.rent_collected_amount,
                    payment_date: data.payment_date,
                    rent_collected: data.rent_collected,
                    paid_from: data.paid_from,
                    paid_till: data.paid_till,
                    arrival_date: data.arrival_date,
                    period_of_stay: data.period_of_stay,
                    number_of_tenants: 1
                };

                try {
                    const res = await API.tenants.create(payload);
                    if (res.success) {
                        createdCount++;
                    } else {
                        errors.push(`${data.full_name}: ${res.message}`);
                    }
                } catch (err) {
                    errors.push(`${data.full_name}: ${err.message}`);
                }
            }

            if (createdCount > 0) {
                showToast(`${createdCount} tenant(s) added successfully.${errors.length > 0 ? ` Errors: ${errors.join('; ')}` : ''}`, "success");
                tenantModal.hide();
                loadTenants();
            } else {
                showToast(`Failed to add tenants: ${errors.join('; ')}`, "danger");
            }

            LOADER.hide(btn);
        } catch (error) {
            showToast(error.message || "An error occurred.", "danger");
            LOADER.hide(btn);
        }
    });

    // ============================================
    window.downloadTenantAgreement = async function(id) {
        if (!canViewTenants) { showToast("You don't have permission to view tenant agreements.", "warning"); return; }
        try {
            const token = Auth.getToken() || Auth.getTokenFromStorage();
            if (!token) { showToast("Please login again to download the agreement.", "warning"); return; }
            const url = `${API_CONFIG.baseURL}/tenants/${encodeURIComponent(id)}/agreement.pdf`;
            const response = await window.__lkFetch(url, {
                method: 'GET',
                headers: { 'Authorization': `Bearer ${token}`, 'Accept': 'application/pdf' }
            });
            if (!response.ok) {
                let message = 'Unable to download agreement PDF.';
                const ct = (response.headers.get('content-type') || '').toLowerCase();
                if (ct.includes('application/json')) {
                    try { const body = await response.json(); message = body.message || message; } catch (_) {}
                }
                showToast(message, 'warning');
                return;
            }
            const blob = await response.blob();
            // Guard against JSON error bodies returned as blob
            if (blob.type && blob.type.includes('application/json')) {
                try {
                    const text = await blob.text();
                    const body = JSON.parse(text);
                    showToast(body.message || 'Unable to download agreement PDF.', 'warning');
                    return;
                } catch (_) {}
            }
            const objectUrl = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = objectUrl;
            link.download = `LivinKey-Agreement-${id}.pdf`;
            document.body.appendChild(link);
            link.click();
            link.remove();
            URL.revokeObjectURL(objectUrl);
            showToast('Agreement PDF downloaded.', 'success');
        } catch (error) {
            console.error('downloadTenantAgreement error:', error);
            showToast('Unable to download agreement PDF. Please try again.', 'danger');
        }
    };

    // EDIT TENANT
    // ============================================
    window.editTenant = async function(id) {
        if (!canEditTenants) {
            showToast("You don't have permission to edit tenants.", "warning");
            return;
        }
        
        try {
            const res = await API.tenants.getById(id);
            if (!res.success || !res.data) {
                showToast("Tenant not found.", "danger");
                return;
            }
            const t = res.data;
            isEditMode = true;
            editingTenantId = id;
            document.getElementById("tenantModalTitle").textContent = "Edit Tenant";
            document.getElementById("tenantId").value = id;
            document.getElementById("editMode").value = "true";

            if (t.role === 'guest') {
                document.getElementById("tRole").value = "Guest";
                toggleRoleFields();
                document.getElementById("tGuestName").value = t.full_name || '';
                document.getElementById("tGuestEmail").value = t.email || '';
                if (guestNationalityDropdown) {
                    guestNationalityDropdown.setValue(t.nationality || 'Indian');
                }
                if (guestCodeDropdown) {
                    guestCodeDropdown.setValue(t.country_code || '+91');
                }
                document.getElementById("tGuestPhone").value = t.phone || '';
                tenantModal.show();
                return;
            }

            document.getElementById("tRole").value = "Tenant";
            toggleRoleFields();
            await loadPgDropdown("tPg");
            document.getElementById("tPg").value = t.pg_id || '';
            if (t.pg_id) {
                await loadRoomDropdown(t.pg_id, "tRoom", t.room_number);
                document.getElementById("tRoom").value = t.room_number || '';
            }

            document.getElementById("numTenants").value = 1; try { refreshRoomCapacityInfo(); } catch (_) {}
            generateTenantEntries(1);

            const entry = document.querySelector('.tenant-entry');
            const stay = sharedStay();
            if (entry && stay) {
                const nameInput = entry.querySelector('.tenant-name');
                if (nameInput) nameInput.value = t.full_name || '';

                const emailInput = entry.querySelector('.tenant-email');
                if (emailInput) emailInput.value = t.email || '';

                const natHidden = entry.querySelector('.tenant-nationality');
                const natSearch = entry.querySelector('.tenant-nationality-search');
                const residencySelect = entry.querySelector('.tenant-residency');
                const residency = t.residency || 'national';

                if (residencySelect) residencySelect.value = residency;

                if (residency === 'national') {
                    if (natHidden) natHidden.value = 'Indian';
                    if (natSearch) natSearch.value = 'Indian';
                } else {
                    if (natHidden) natHidden.value = t.nationality || '';
                    if (natSearch) natSearch.value = t.nationality || '';
                }

                const codeHidden = entry.querySelector('.tenant-code');
                const codeSearch = entry.querySelector('.tenant-code-search');
                if (codeHidden) codeHidden.value = t.country_code || '+91';
                if (codeSearch) codeSearch.value = t.country_code || '+91';

                const phoneInput = entry.querySelector('.tenant-phone');
                if (phoneInput) phoneInput.value = t.phone || '';

                const intlPhoneInput = entry.querySelector('.tenant-international-phone');
                if (intlPhoneInput) intlPhoneInput.value = t.international_phone || '';
                const parentPhoneInput = entry.querySelector('.tenant-parent-phone');
                if (parentPhoneInput) parentPhoneInput.value = t.parent_phone || '';

                const genderSelect = entry.querySelector('.tenant-gender');
                if (genderSelect) genderSelect.value = t.gender || 'male';

                const periodInput = stay.querySelector('.tenant-period-of-stay');
                if (periodInput) periodInput.value = t.period_of_stay || '';

                editOriginalRoom = t.room_number || null;
                const terms = roomInfo[t.room_number];
                const rentInput = stay.querySelector('.tenant-rent');
                if (rentInput) rentInput.value = terms?.rent ?? t.rent ?? 0;

                const securityInput = stay.querySelector('.tenant-security-fee');
                if (securityInput) {
                    securityInput.value = t.security_fee ?? terms?.security ?? 0;
                    if (securityReturned(t)) {
                        securityInput.readOnly = true;
                        stay.querySelector('.tenant-security-help').textContent = 'Already returned for this room.';
                    }
                }

                refreshRoomShares();

                const paymentDateInput = stay.querySelector('.tenant-payment-date');
                if (paymentDateInput) paymentDateInput.value = t.payment_date || 1;

                const arrivalInput = stay.querySelector('.tenant-arrival-date');
                if (arrivalInput) {
                    arrivalInput.value = toDateInputValue(t.arrival_date);
                }

                // Edit mode: no paid-from / paid-till inputs. Payments live in their own panel / manager.
                stay.querySelector('.tenant-pay-add')?.classList.add('d-none');
                const payEdit = stay.querySelector('.tenant-pay-edit');
                if (payEdit) {
                    payEdit.classList.remove('d-none');
                    if (window.TenantPayments) TenantPayments.mountEditPanel(payEdit.querySelector('.tenant-pay-panel'), id);
                }

                const aadhaarInput = entry.querySelector('.tenant-aadhaar');
                if (aadhaarInput) aadhaarInput.value = t.aadhaar_id || '';

                const parentAadhaarInput = entry.querySelector('.tenant-parent-aadhaar');
                if (parentAadhaarInput) parentAadhaarInput.value = t.father_aadhaar_id || '';

                const cformInput = entry.querySelector('.tenant-cform');
                if (cformInput) cformInput.value = t.c_form_number || '';

                const efrroFromInput = entry.querySelector('.tenant-efrro-from');
                if (efrroFromInput) {
                    efrroFromInput.value = toDateInputValue(t.efrro_from);
                }

                const efrroTillInput = entry.querySelector('.tenant-efrro-till');
                if (efrroTillInput) {
                    efrroTillInput.value = toDateInputValue(t.efrro_till);
                }

                if (residencySelect) {
                    residencySelect.dispatchEvent(new Event('change'));

                    if (residency === 'international') {
                        if (efrroFromInput) efrroFromInput.value = toDateInputValue(t.efrro_from);
                        if (efrroTillInput) efrroTillInput.value = toDateInputValue(t.efrro_till);
                    }
                }
                showEfrroSource(entry, t.efrro_source);
            }

            tenantModal.show();
        } catch (error) {
            showToast("Error loading tenant: " + error.message, "danger");
        }
    };

    // Dates read from the approved e-FRRO are locked; they open for typing only when reading failed,
    // or when the admin deliberately chooses to correct them.
    function showEfrroSource(entry, source) {
        const box = entry.querySelector('.tenant-efrro-source');
        const inputs = [entry.querySelector('.tenant-efrro-from'), entry.querySelector('.tenant-efrro-till')];
        if (!box || inputs.some(i => !i)) return;
        const lock = (on) => inputs.forEach(i => { i.readOnly = on; if (on) i.dataset.locked = '1'; else delete i.dataset.locked; });
        lock(!!source?.automatic);
        let html = '';
        if (source?.automatic) {
            html = `<div class="alert alert-success d-flex flex-wrap justify-content-between align-items-center gap-2 py-2 mb-0 small">
                <span><i class="bi bi-magic me-1"></i>e-FRRO dates were read automatically from the approved document.</span>
                <button type="button" class="btn btn-outline-brand btn-sm tenant-efrro-unlock">Correct manually</button></div>`;
        } else if (source?.status === 'needs_review') {
            html = `<div class="alert alert-warning py-2 mb-0 small"><i class="bi bi-exclamation-triangle me-1"></i>The dates could not be read from the approved e-FRRO. ${lkEsc(source.note || '')} Please enter them here.</div>`;
        } else if (source?.status === 'processing') {
            html = '<div class="alert alert-info py-2 mb-0 small"><i class="bi bi-hourglass-split me-1"></i>The approved e-FRRO is still being read.</div>';
        }
        box.innerHTML = html;
        box.classList.toggle('d-none', !html);
        box.querySelector('.tenant-efrro-unlock')?.addEventListener('click', () => {
            lock(false);
            box.classList.add('d-none');
            inputs[0].focus();
        });
    }

    // ============================================
    // CHECK OUT / ARCHIVE TENANT (soft — history preserved)
    // ============================================
    const confirmModal = new bootstrap.Modal(document.getElementById("confirmModal"));
    let archiveTargetId = null;
    let archiveMode = 'archive'; // 'archive' | 'checkout'

    function resolveTenant(id, cb) {
        let tenant = allTenants.find(t => String(t.id) === String(id));
        if (tenant) { cb(tenant); return; }
        loadTenants().then(() => {
            tenant = allTenants.find(t => String(t.id) === String(id));
            if (tenant) { cb(tenant); return; }
            API.tenants.getById(id).then(res => {
                if (res.success && res.data) cb(res.data);
                else showToast("Tenant not found. Please refresh and try again.", "danger");
            }).catch(() => showToast("Unable to find tenant.", "danger"));
        });
    }

    window.checkoutTenant = function(id) {
        if (!window.LK_IS_SUPER_ADMIN) {
            showToast("Checkouts are requested by the tenant in the app and approved in the Checkouts module.", "warning");
            return;
        }
        resolveTenant(id, (tenant) => showArchiveConfirm(id, tenant, 'checkout'));
    };

    window.archiveTenant = function(id) {
        if (!canDeleteTenants) {
            showToast("You don't have permission to archive tenants.", "warning");
            return;
        }
        resolveTenant(id, (tenant) => showArchiveConfirm(id, tenant, 'archive'));
    };

    // backward alias
    window.deleteTenant = window.archiveTenant;

    function showArchiveConfirm(id, tenant, mode) {
        archiveTargetId = id;
        archiveMode = mode;
        const isCheckout = mode === 'checkout';
        document.getElementById("confirmTitle").textContent = isCheckout
            ? `Check out ${tenant.full_name}?`
            : `Archive ${tenant.full_name}?`;

        const extra = isCheckout
            ? `<div class="mt-3 text-start">
                 <label class="form-label">Checkout date <span class="text-danger">*</span></label>
                 <input type="date" class="form-control" id="checkoutDateInput" value="${lkLocalISO(new Date())}">
                 <label class="form-label mt-2">Reason <span class="text-danger">*</span></label>
                 <textarea class="form-control" id="archiveReasonInput" rows="2" placeholder="Why is this tenant being checked out by an admin?"></textarea>
                 <p class="small text-muted mt-2 mb-0">Admin override: use this only when the tenant cannot check out in the app. The tenant moves to <strong>Checkouts</strong> (history and documents are kept) and the return of the room security is tracked there.</p>
               </div>`
            : `<div class="mt-3 text-start">
                 <label class="form-label">Archive reason (optional)</label>
                 <textarea class="form-control" id="archiveReasonInput" rows="2" placeholder="Optional reason"></textarea>
                 <p class="small text-muted mt-2 mb-0">Tenant will move to <strong>Archive</strong>. Nothing is permanently deleted. Use permanent delete from Archive if needed.</p>
               </div>`;

        document.getElementById("confirmBody").innerHTML = extra;
        document.getElementById("confirmActionBtn").textContent = isCheckout ? 'Check Out' : 'Move to Archive';
        document.getElementById("confirmActionBtn").onclick = async function() {
            const btn = this;
            const reasonEl = document.getElementById("archiveReasonInput");
            const reason = reasonEl ? reasonEl.value.trim() : null;
            LOADER.show(btn, isCheckout ? 'Checking out...' : 'Archiving...');
            try {
                let res;
                if (isCheckout) {
                    const dateEl = document.getElementById("checkoutDateInput");
                    const checkout_date = dateEl ? dateEl.value : null;
                    if (!checkout_date) {
                        showToast("Checkout date is required.", "warning");
                        LOADER.hide(btn);
                        return;
                    }
                    if (!reason || reason.length < 3) {
                        showToast("Please give a reason for the override.", "warning");
                        LOADER.hide(btn);
                        return;
                    }
                    res = await API.tenants.checkout(archiveTargetId, checkout_date, reason || null);
                } else {
                    res = await API.tenants.delete(archiveTargetId, reason || null);
                }
                if (res.success) {
                    showToast(res.message || (isCheckout ? "Tenant checked out." : "Tenant archived."), "success");
                    confirmModal.hide();
                    allTenants = allTenants.filter(t => String(t.id) !== String(archiveTargetId));
                    window.LK_TENANTS = allTenants;
                    renderTable();
                    renderStats();
                } else {
                    showToast(res.message || "Action failed.", "danger");
                }
            } catch (error) {
                showToast(error.message || "An error occurred.", "danger");
            }
            LOADER.hide(btn);
        };
        confirmModal.show();
    }

    // ============================================
    // DOCUMENTS MODAL
    // ============================================
    const docsModal = new bootstrap.Modal(document.getElementById("docsModal"));
    let currentDocTenantId = null;

    window.openDocs = async function(id) {
        currentDocTenantId = id;
        
        if (!Auth.isAuthenticated()) {
            const token = Auth.getTokenFromStorage();
            if (token) {
                localStorage.setItem('lk_token', token);
                const session = localStorage.getItem('lk_session');
                if (session) {
                    localStorage.setItem('lk_session', session);
                }
                if (Auth.isAuthenticated()) {
                    showToast("Session restored. Please try again.", "success");
                    openDocs(id);
                    return;
                }
            }
            showToast("Please login as admin to view documents.", "warning");
            return;
        }
        
        try {
            const res = await API.tenants.getById(id);
            if (!res.success || !res.data) {
                showToast("Tenant not found.", "danger");
                return;
            }
            const t = res.data;
            document.getElementById("docsTenantName").textContent = t.full_name || 'Tenant';

            try {
                const docRes = await API.documents.admin.getByTenant(id);
                const docTypes = t.residency === 'national'
                    ? NATIONAL_DOC_KEYS
                    : ['passport_photo', 'signature', 'passport', 'visa', 'arrival_stamp', 'c_form', 'efrro', 'university_id', 'agreement'];

                const docLabels = {
                    'passport_photo': 'Passport Size Photo',
                    'signature': 'Signature',
                    'tenant_aadhaar_front': 'Tenant Aadhaar (Front)',
                    'tenant_aadhaar_back': 'Tenant Aadhaar (Back)',
                    'parent_aadhaar_front': 'Parent Aadhaar (Front)',
                    'parent_aadhaar_back': 'Parent Aadhaar (Back)',
                    'tenant_aadhaar': 'Tenant Aadhaar',
                    'parent_aadhaar': 'Parent Aadhaar',
                    'university_id': 'University ID',
                    'passport': 'Passport',
                    'visa': 'Visa',
                    'arrival_stamp': 'Arrival Stamp',
                    'c_form': 'C-Form',
                    'efrro': 'E-FRRO',
                    'agreement': 'Agreement',
                    // Vehicle documents (shown in their own section below)
                    'vehicle_photo': 'Vehicle Photo',
                    'vehicle_rc': 'RC Photo',
                    'driver_license': 'Driver License'
                };
                const vehicleKeys = ['vehicle_photo', 'vehicle_rc', 'driver_license'];
                let docs = [];
                
                if (docRes.success && docRes.data) {
                    if (Array.isArray(docRes.data)) {
                        docs = docRes.data;
                    } 
                    else if (docRes.data.uploaded_documents && Array.isArray(docRes.data.uploaded_documents)) {
                        docs = docRes.data.uploaded_documents;
                    } 
                    else if (docRes.data.documents && Array.isArray(docRes.data.documents)) {
                        docs = docRes.data.documents;
                    }
                }
                
                const uploadedTypes = docs.map(d => d.document_type);
                window._currentTenantDocs = docs; // keep for bulk download
                
                // Update document cache with this tenant's status
                const requiredTypes = getRequiredDocumentTypes(t.residency || 'national');
                const missing = requiredTypes.filter(type => !hasDocType(uploadedTypes, type));
                documentStatusCache[id] = missing.length === 0;
                updatePendingDocsBadge();

                const renderDocCard = (key) => {
                    const has = !!hasDocType(uploadedTypes, key);
                    const doc = docs.find(d => d.document_type === key) || (DOC_LEGACY_ALIAS[key] ? docs.find(d => d.document_type === DOC_LEGACY_ALIAS[key]) : undefined);
                    const dUrl = (doc?.document_url || '').toLowerCase();
                    const isPdfDoc = has && (dUrl.includes('.pdf') || dUrl.includes('/raw/') || (doc?.mime_type && String(doc.mime_type).toLowerCase().includes('pdf')) ||
                        (key === 'agreement' && !dUrl.match(/\.(jpg|jpeg|png|gif|webp|bmp)(\?|$)/i)));
                    return `
                    <div class="col-md-4 col-6">
                        <div class="doc-thumb">
                            ${!has ? `<img src="https://placehold.co/300x160/E1E8D8/7C8A76?text=${encodeURIComponent(docLabels[key])}" alt="${docLabels[key]}">` :
                             (isPdfDoc ? `<div style="height:160px;display:flex;align-items:center;justify-content:center;background:#1a1a1a;cursor:pointer;" onclick="previewDoc('${(doc?.document_url || '').replace(/'/g, "\\'")}','${(docLabels[key] || key).replace(/'/g, "\\'")}','${doc?.id}')"><i class="bi bi-file-earmark-pdf" style="font-size:3rem;color:#e74c3c;"></i></div>` :
                             `<img loading="lazy" decoding="async" src="${doc?.document_url || '#'}" alt="${docLabels[key]}" style="height:160px;object-fit:cover;cursor:pointer;width:100%;" onclick="previewDoc('${(doc?.document_url || '').replace(/'/g, "\\'")}','${(docLabels[key] || key).replace(/'/g, "\\'")}','${doc?.id}')" onerror="this.onerror=null;this.src='https://placehold.co/300x160/E1E8D8/7C8A76?text=${encodeURIComponent(docLabels[key])}';this.onclick=null;">`)}
                            <div class="doc-actions">
                                ${has ? `<button class="btn-icon" style="background:#fff;" title="Preview" onclick="previewDoc('${(doc?.document_url || '').replace(/'/g, "\\'")}','${(docLabels[key] || key).replace(/'/g, "\\'")}','${doc?.id}')"><i class="bi bi-eye"></i></button>` : ''}
                                ${has ? `<button class="btn-icon" style="background:#fff;" title="Download" onclick="downloadDoc('${doc?.id}')"><i class="bi bi-download"></i></button>` : ''}
                                ${has && canDeleteTenants ? `<button class="btn-icon" style="background:#fff;color:var(--danger);" title="Delete" onclick="deleteDoc('${doc?.id}')"><i class="bi bi-trash3"></i></button>` : ''}
                            </div>
                            <div class="doc-label">
                                <div class="fw-bold">${docLabels[key]}</div>
                                ${has ? '<span class="chip chip-green ms-1">Uploaded</span>' : '<span class="chip chip-gray ms-1">Missing</span>'}
                            </div>
                        </div>
                    </div>`;
                };

                // ---- Vehicle documents (photo, RC, driving licence) ----
                let vehicle = { has_vehicle: false, vehicle_number: null };
                try {
                    const vRes = await API.documents.admin.getVehicle(id);
                    if (vRes && vRes.success && vRes.data) vehicle = vRes.data;
                } catch (vErr) { console.warn("Vehicle info unavailable:", vErr); }
                const hasVehicleDocs = vehicleKeys.some(k => uploadedTypes.includes(k));
                let vehicleHtml = '';
                if (vehicle.has_vehicle || hasVehicleDocs) {
                    const vUploaded = vehicleKeys.filter(k => uploadedTypes.includes(k)).length;
                    vehicleHtml = `
                    <div class="col-12 mt-2">
                        <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 border-top pt-3">
                            <h6 class="mb-0"><i class="bi bi-car-front me-2"></i>Vehicle documents
                                <span class="chip ${vUploaded === vehicleKeys.length ? 'chip-green' : 'chip-amber'} ms-1">${vUploaded}/${vehicleKeys.length} uploaded</span></h6>
                            <div class="small">
                                ${vehicle.vehicle_number
                                    ? `<span class="text-muted-soft">Vehicle number:</span> <strong>${lkEsc(vehicle.vehicle_number)}</strong>`
                                    : '<span class="text-muted-soft">Vehicle number not entered</span>'}
                            </div>
                        </div>
                        ${!vehicle.has_vehicle ? '<div class="small text-muted-soft mt-1">The tenant has switched off “Has vehicle”, but these documents are still on file.</div>' : ''}
                    </div>` + vehicleKeys.map(renderDocCard).join("");
                }

                document.getElementById("docsGrid").innerHTML = docTypes.map(renderDocCard).join("") + vehicleHtml;

                docsModal.show();
            } catch (docError) {
                console.error("Document fetch error:", docError);
                if (docError.status === 401 || docError.status === 403 || 
                    docError.message?.includes('Invalid user role') || 
                    docError.message?.includes('Access denied')) {
                    
                    const token = localStorage.getItem('lk_token');
                    if (token) {
                        localStorage.setItem('lk_token', token);
                        const session = localStorage.getItem('lk_session');
                        if (session) {
                            localStorage.setItem('lk_session', session);
                        }
                        try {
                            const retryRes = await API.documents.admin.getByTenant(id);
                            if (retryRes.success) {
                                openDocs(id);
                                return;
                            }
                        } catch (retryError) {
                            Auth.clear();
                            showToast("Your session has expired. Please login again.", "warning");
                            setTimeout(() => {
                                window.location.href = 'index.html';
                            }, 1500);
                            return;
                        }
                    }
                    
                    Auth.clear();
                    showToast("Your session has expired. Please login again.", "warning");
                    setTimeout(() => {
                        window.location.href = 'index.html';
                    }, 1500);
                } else {
                    showToast("Error loading documents: " + (docError.message || "Unknown error"), "danger");
                }
                document.getElementById("docsGrid").innerHTML = `
                    <div class="col-12 text-center py-4">
                        <i class="bi bi-file-earmark-text" style="font-size: 2rem; color: var(--muted);"></i>
                        <p class="text-muted-soft mt-2">No documents available for this tenant.</p>
                        <small class="text-muted-soft">Please refresh and try again if you believe this is an error.</small>
                    </div>
                `;
                docsModal.show();
            }
        } catch (error) {
            console.error("Error loading tenant:", error);
            showToast("Error loading tenant: " + (error.message || "Unknown error"), "danger");
        }
    };

    // ============================================
    // DOCUMENT ACTIONS
    // ============================================
    let docPreviewModalInstance = null;
    try { docPreviewModalInstance = new bootstrap.Modal(document.getElementById("docPreviewModal")); } catch (_) {}

    window.previewDoc = function(url, title, docId) {
        if (!url || url === '#' || url === 'undefined') {
            showToast("No preview available for this document.", "warning");
            return;
        }
        const body = document.getElementById("docPreviewBody");
        const titleEl = document.getElementById("docPreviewTitle");
        const dl = document.getElementById("docPreviewDownload");
        if (titleEl) titleEl.textContent = title || 'Document Preview';
        if (dl) {
            dl.href = url;
            dl.onclick = function(e) {
                e.preventDefault();
                if (docId) downloadDoc(docId);
                else window.open(url, '_blank');
            };
        }
        const lower = (url || '').toLowerCase();
        const isPdf = lower.includes('.pdf') || lower.includes('application/pdf') || lower.includes('/raw/');
        const hasId = docId && docId !== 'undefined' && docId !== 'null';
        if (hasId) {
            // Everything is streamed through the API (see lkRenderDocPreview in api.js) so PDFs always open.
            body.innerHTML = '<div id="docPreviewViewer"></div>';
            const viewer = body.querySelector('#docPreviewViewer');
            if (isPdf || (!lower.match(/\.(jpg|jpeg|png|gif|webp|bmp)(\?|$)/i) && lower.includes('cloudinary'))) {
                window.lkRenderDocPreview(viewer, docId, title);
            } else {
                viewer.innerHTML = `<img src="${lkEsc(url)}" alt="${lkEsc(title || 'Document')}" style="max-width:100%;max-height:70vh;object-fit:contain;border-radius:8px;">`;
                viewer.querySelector('img').onerror = function () { this.onerror = null; window.lkRenderDocPreview(viewer, docId, title); };
            }
        } else if (isPdf) {
            body.innerHTML = `<p class="text-center py-4">This file can only be opened with Download.</p>`;
        } else {
            body.innerHTML = `<img src="${lkEsc(url)}" alt="${lkEsc(title || 'Document')}" style="max-width:100%;max-height:70vh;object-fit:contain;border-radius:8px;">`;
        }
        if (docPreviewModalInstance) docPreviewModalInstance.show();
        else {
            // fallback: open in new tab
            window.open(url, '_blank');
        }
    };

    window.downloadAllTenantDocs = async function() {
        if (!currentDocTenantId) {
            showToast("No tenant selected.", "warning");
            return;
        }
        const token = Auth.getTokenFromStorage();
        if (!token) {
            showToast("Please login to download documents.", "warning");
            return;
        }
        try {
            const docs = window._currentTenantDocs || [];
            const ids = docs.map(d => d.id).filter(Boolean);
            if (!ids.length) {
                showToast("No uploaded documents to download.", "info");
                return;
            }
            showToast("Preparing ZIP download...", "info");
            const response = await window.__lkFetch(`${API_CONFIG.baseURL}/documents/admin/download`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({ documentIds: ids })
            });
            if (!response.ok) {
                let message = 'Unable to download documents.';
                try { const body = await response.json(); message = body.message || message; } catch (_) {}
                showToast(message, 'warning');
                return;
            }
            const blob = await response.blob();
            const objectUrl = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = objectUrl;
            link.download = `tenant-${currentDocTenantId}-documents.zip`;
            document.body.appendChild(link);
            link.click();
            link.remove();
            URL.revokeObjectURL(objectUrl);
            showToast("Download started.", "success");
        } catch (error) {
            console.error(error);
            showToast("Unable to download documents. Please try again.", "danger");
        }
    };

    window.downloadDoc = function(docId) {
        const token = Auth.getTokenFromStorage();
        if (!token) {
            showToast("Please login to download documents.", "warning");
            return;
        }
        window.openAuthorizedUrl(`/documents/admin/${encodeURIComponent(docId)}/download`);
    };

    window.deleteDoc = async function(docId) {
        if (!canDeleteTenants) {
            showToast("You don't have permission to delete documents.", "warning");
            return;
        }
        if (!confirm("Delete this document?")) return;
        try {
            const res = await API.documents.admin.delete(docId);
            if (res.success) {
                showToast("Document deleted.", "success");
                // Update cache - mark as missing
                if (currentDocTenantId) {
                    documentStatusCache[currentDocTenantId] = false;
                    updatePendingDocsBadge();
                    openDocs(currentDocTenantId);
                }
            } else {
                showToast(res.message || "Failed to delete document.", "danger");
            }
        } catch (error) {
            showToast("Error deleting document: " + error.message, "danger");
        }
    };

    // ============================================
    // PG FILTER CLEAR
    // ============================================
    document.getElementById("pgFilterClear")?.addEventListener("click", function() {
        const select = document.getElementById("pgFilter");
        if (select) {
            select.value = "all";
            currentPgFilter = "all";
            renderTable();
        }
    });

    // ============================================
    // TABLE KIT: sorting, paging, column toggle, CSV, bulk selection
    // ============================================
    // Full-detail CSV from the data (the table itself shows grouped columns)
    document.getElementById('tenantsExportBtn')?.addEventListener('click', () => {
        const rows = window.__tenantsShown || allTenants || [];
        if (!rows.length) { LKUI.toast('There are no tenants to export.', 'warning'); return; }
        const head = ['Name', 'Email', 'Phone', 'PG', 'Room', 'Period of stay (months)', 'Agreement', 'Room rent', 'Room security (shared)', 'Security returned', 'Nationality', 'Gender', 'Payment day', 'Arrival date', 'e-FRRO till', 'Bill status', 'Last seen in app'];
        const out = [head].concat(rows.map(t => [t.full_name, t.email, ((t.country_code || '') + ' ' + (t.phone || '')).trim(), t.pg_name, t.room_number, t.period_of_stay, t.agreement_status, t.rent, t.security_fee, securityReturned(t) ? 'Yes' : 'No', t.nationality, t.gender, t.payment_date, t.arrival_date ? formatDate(t.arrival_date) : '', t.efrro_till ? formatDate(t.efrro_till) : '', String(t.bill_status || '').replace(/_/g, ' '), t._last_app_activity ? formatDateTime(t._last_app_activity) : '']));
        LKUI.downloadCSV(out, `tenants-${new Date().toISOString().slice(0, 10)}.csv`);
        LKUI.toast(`Exported ${rows.length} tenant${rows.length === 1 ? '' : 's'}`, 'success');
    });

    LKUI.table('#tenantsTable', {
        key: 'tenants', noun: 'tenant', skipCols: [5],
        bulk: {
            idOf: tr => tr.dataset.id,
            actions: [
                { label: 'Message', icon: 'bi-megaphone', run: (ids) => {
                    sessionStorage.setItem('lk_notify_preselect', JSON.stringify(ids));
                    window.location.href = 'notifications.html?preselect=1'; return false; } },
                { label: 'Archive', icon: 'bi-archive', danger: true, visible: () => canDeleteTenants, run: async (ids) => {
                    const reason = await LKUI.prompt({ title: `Archive ${ids.length} tenant${ids.length === 1 ? '' : 's'}?`, body: 'They move to the Tenant Archive and can be restored later.', label: 'Reason (optional)', placeholder: 'e.g. Semester ended', confirmText: 'Archive', tone: 'warn', icon: 'bi-archive' });
                    if (reason === null) return false;
                    const r = await LKUI.runBatch(ids, id => API.tenants.delete(id, reason || null), { title: 'Archiving tenants…' });
                    LKUI.toast(r.failed.length ? `Archived ${r.ok}, ${r.failed.length} failed: ${r.failed[0].error}` : `Archived ${r.ok} tenant${r.ok === 1 ? '' : 's'}`, r.failed.length ? 'warning' : 'success');
                    loadTenants(); return true; } }
            ]
        }
    });


    // ============================================
    // VIEW (complete details) / BLOCK / UNBLOCK
    // ============================================
    const viewModalEl = document.getElementById("viewTenantModal");
    const viewModal = viewModalEl ? new bootstrap.Modal(viewModalEl) : null;
    const blockModalEl = document.getElementById("blockTenantModal");
    const blockModal = blockModalEl ? new bootstrap.Modal(blockModalEl) : null;
    let blockingTenantId = null;

    const vx = (v) => (v === null || v === undefined || String(v).trim() === '') ? '—' : LKUI.esc(v);
    const vdate = (d) => d ? LKUI.esc(formatDate(d)) : '—';
    const vdt = (d) => d ? LKUI.esc(formatDateTime(d)) : '—';
    const vrow = (label, value) => `<div class="col-6 col-lg-4"><div class="small text-muted-soft">${label}</div><div class="fw-semibold" style="word-break:break-word">${value}</div></div>`;
    const vsec = (title, icon, inner) => `<div class="section-card mb-3"><div class="card-head"><div><h6 class="mb-0"><i class="bi ${icon} me-2"></i>${title}</h6></div></div><div class="row g-3">${inner}</div></div>`;

    window.viewTenant = async function(id) {
        if (!viewModal) return;
        document.getElementById("viewTenantTitle").textContent = "Tenant details";
        document.getElementById("viewTenantSub").textContent = "";
        document.getElementById("viewTenantBody").innerHTML = '<div class="text-center py-5 text-muted-soft">Loading…</div>';
        document.getElementById("viewTenantFooter").innerHTML = '<button class="btn btn-outline-brand" data-bs-dismiss="modal">Close</button>';
        viewModal.show();
        try {
            const r = await API.tenants.getFull(id);
            if (!r.success) throw new Error(r.message || "Could not load details");
            const { tenant: t, documents, bills, roommates, agreement_status, outstanding_due, app } = r.data;
            document.getElementById("viewTenantTitle").textContent = t.full_name || "Tenant";
            document.getElementById("viewTenantSub").textContent = `${t.pg_name || '—'} · Room ${t.room_number || '—'}`;

            const statusChip = Number(t.is_blocked) === 1
                ? '<span class="chip chip-red"><i class="bi bi-slash-circle"></i> Blocked</span>'
                : (t.status === 'checked_out' ? '<span class="chip chip-gray">Checked out</span>'
                    : (Number(t.is_active) === 1 ? '<span class="chip chip-green">Active</span>' : '<span class="chip chip-gray">Inactive</span>'));

            let html = '';
            if (Number(t.is_blocked) === 1) {
                html += `<div class="alert alert-danger"><strong><i class="bi bi-slash-circle me-1"></i>This tenant is blocked.</strong><div>Reason: ${vx(t.block_reason)}</div><div class="small">Blocked ${vdt(t.blocked_at)}${t.blocked_by_name ? ' by ' + vx(t.blocked_by_name) : ''}</div></div>`;
            }
            html += vsec('Personal information', 'bi-person',
                vrow('Full name', vx(t.full_name)) + vrow('Status', statusChip) + vrow('Gender', `<span style="text-transform:capitalize">${vx(t.gender)}</span>`) +
                vrow('Email', vx(t.email)) + vrow('Phone', vx(`${t.country_code || ''} ${t.phone || ''}`)) + vrow('International phone', vx(t.international_phone)) +
                vrow('Parent phone', vx(t.parent_phone)) + vrow('Nationality', vx(t.nationality)) + vrow('Residency', `<span style="text-transform:capitalize">${vx(t.residency)}</span>`) +
                vrow('Aadhaar ID', vx(t.aadhaar_id)) + vrow('Father Aadhaar ID', vx(t.father_aadhaar_id)) + vrow('Added on', vdt(t.created_at)) + vrow('Added by', vx(t.created_by_name)));
            html += vsec('Stay & rent', 'bi-house-door',
                vrow('PG', vx(t.pg_name)) + vrow('Room', vx(t.room_number)) + vrow('Room capacity', vx(t.capacity)) +
                vrow('Room rent', fmtINR(t.rent || 0)) + vrow('Room security (whole room)', fmtINR(t.security_fee || 0) + (securityReturned(t) ? ' (returned)' : '')) + vrow('Payment day', t.payment_date ? 'Day ' + vx(t.payment_date) : '—') +
                vrow('Arrival date', vdate(t.arrival_date)) + vrow('Period of stay', t.period_of_stay ? `${vx(t.period_of_stay)} month(s)` : '—') +
                vrow('Paid from', vdate(t.paid_from)) + vrow('Paid till', vdate(t.paid_till)) +
                vrow('Vehicle', Number(t.has_vehicle) === 1 ? vx(t.vehicle_number || 'Yes') : 'No') +
                vrow('Roommates', roommates && roommates.length ? roommates.map(x => LKUI.esc(x.full_name)).join(', ') : 'None') +
                vrow('Agreement', agreement_status === 'accepted' ? '<span class="chip chip-green">Accepted</span>' : agreement_status === 'pending' ? '<span class="chip chip-red">Pending</span>' : '<span class="chip chip-gray">Not required</span>') +
                vrow('Outstanding dues', `<span class="${outstanding_due > 0 ? 'text-danger' : 'text-success'}">${fmtINR(outstanding_due || 0)}</span>`));
            if (t.residency === 'international') {
                html += vsec('e-FRRO / C-Form', 'bi-globe2', vrow('C-Form number', vx(t.c_form_number)) + vrow('e-FRRO from', vdate(t.efrro_from)) + vrow('e-FRRO till', vdate(t.efrro_till)));
            }
            const stateChip = { logged_in: '<span class="chip chip-green">Signed in</span>', logged_out: '<span class="chip chip-amber">Signed out</span>', removed: '<span class="chip chip-red">Likely uninstalled</span>' };
            let appRows = vrow('App status', '<span class="text-muted">Could not be loaded. Close and open again.</span>');
            if (app) {
                const phoneList = LKApp.phones(app);
                const devRows = (app.devices || []).slice(0, 6).map(d =>
                    `<div class="d-flex flex-wrap align-items-center gap-2 py-1">${LKApp.phoneChip(d.platform)} <span>${LKApp.version(d.app_version)}</span> ${stateChip[d.state]} <span class="text-muted small">last active ${vdt(d.last_seen_at)}</span></div>`).join('');
                appRows = vrow('App status', `${LKApp.chip(app.status)}<div class="small text-muted fw-normal">${LKApp.meta(app.status).hint}</div>`) +
                    vrow('Phone', phoneList.length ? phoneList.map(LKApp.phoneChip).join(' ') : '—') +
                    vrow('Last active', vdt(app.last_app_activity)) +
                    vrow('App version', app.installed ? LKApp.version(app.app_version) : '—') +
                    ((app.devices || []).length > 1 ? vrow('All phones', devRows) : '');
            }
            html += vsec('Mobile app', 'bi-phone', appRows + vrow('Password set by tenant', Number(t.must_change_password) === 1 ? 'Not yet (temporary password)' : 'Yes'));

            const docStatus = { approved: 'chip-green', pending: 'chip-amber', rejected: 'chip-red' };
            html += `<div class="section-card mb-3"><div class="card-head"><h6 class="mb-0"><i class="bi bi-files me-2"></i>Documents (${documents.length})</h6></div>` +
                (documents.length ? `<div class="table-responsive"><table class="data-table mb-0"><thead><tr><th>Type</th><th>File</th><th>Status</th><th>Uploaded</th><th></th></tr></thead><tbody>` +
                    documents.map(d => `<tr><td style="text-transform:capitalize">${vx(String(d.document_type || '').replace(/_/g, ' '))}</td><td>${vx(d.original_name)}</td><td><span class="chip ${docStatus[d.review_status] || 'chip-gray'}">${vx(d.review_status)}</span></td><td>${vdate(d.created_at)}</td><td class="text-end">${d.id ? `<button type="button" class="btn-icon" title="Open" onclick="downloadDoc('${d.id}')"><i class="bi bi-box-arrow-up-right"></i></button>` : ''}</td></tr>`).join('') +
                    `</tbody></table></div>` : '<div class="text-muted-soft">No documents uploaded yet.</div>') + `</div>`;

            const bst = { paid: 'chip-green', partially_paid: 'chip-amber', unpaid: 'chip-red', overdue: 'chip-red', delayed: 'chip-red' };
            html += `<div class="section-card"><div class="card-head"><h6 class="mb-0"><i class="bi bi-receipt me-2"></i>Recent bills</h6><a class="small" href="bills.html?q=${encodeURIComponent(t.full_name || '')}">All bills</a></div>` +
                (bills.length ? `<div class="table-responsive"><table class="data-table mb-0"><thead><tr><th>Month</th><th>Rent</th><th>Electricity</th><th>Maint.</th><th>Other</th><th>Fine</th><th>Total</th><th>Paid</th><th>Status</th></tr></thead><tbody>` +
                    bills.map(b => `<tr><td>${vx(b.billing_month)}</td><td>${fmtINR(b.rent_amount || 0)}</td><td>${fmtINR(b.electricity_amount || 0)}</td><td>${fmtINR(b.maintenance_amount || 0)}</td><td>${fmtINR(b.other_charges || 0)}</td><td>${fmtINR(b.fine_amount || 0)}</td><td>${fmtINR(b.total_amount || 0)}</td><td>${fmtINR(b.paid_amount || 0)}</td><td><span class="chip ${bst[b.status] || 'chip-gray'}">${vx(String(b.status || '').replace('_', ' '))}</span></td></tr>`).join('') +
                    `</tbody></table></div>` : '<div class="text-muted-soft">No bills yet.</div>') + `</div>`;

            document.getElementById("viewTenantBody").innerHTML = html;
            let foot = '';
            if (canEditTenants) {
                foot += Number(t.is_blocked) === 1
                    ? `<button class="btn btn-outline-brand" onclick="unblockTenant('${t.id}', true)"><i class="bi bi-unlock me-1"></i>Unblock</button>`
                    : `<button class="btn btn-soft-danger" onclick="blockTenant('${t.id}', true)"><i class="bi bi-slash-circle me-1"></i>Block</button>`;
                foot += `<button class="btn btn-outline-brand" onclick="viewModalEditTenant('${t.id}')"><i class="bi bi-pencil me-1"></i>Edit</button>`;
            }
            if (canViewTenants) {
                foot += `<button class="btn btn-outline-brand" onclick="viewModalPayments('${t.id}')"><i class="bi bi-cash-coin me-1"></i>Rent payments</button>`;
            }
            if (window.LK_IS_SUPER_ADMIN) {
                foot += `<button class="btn btn-outline-brand" onclick="resetTenantPassword('${t.id}', true)"><i class="bi bi-key me-1"></i>Reset password</button>`;
            }
            foot += '<button class="btn btn-brand" data-bs-dismiss="modal">Close</button>';
            document.getElementById("viewTenantFooter").innerHTML = foot;
        } catch (e) {
            document.getElementById("viewTenantBody").innerHTML = `<div class="text-center py-5 text-danger">${LKUI.esc(e.message || 'Could not load details')}</div>`;
        }
    };

    window.viewModalEditTenant = function(id) { viewModal && viewModal.hide(); setTimeout(() => window.editTenant(id), 250); };

    // Rent payments manager (record / correct / void) - see tenant-payments.js
    window.openTenantPayments = function(id) {
        if (!canViewTenants) { showToast("You don't have permission to view tenant payments.", "warning"); return; }
        if (window.TenantPayments) TenantPayments.open(id);
    };
    window.viewModalPayments = function(id) { viewModal && viewModal.hide(); setTimeout(() => window.openTenantPayments(id), 250); };
    window.lkReloadTenants = function() { return loadTenants(); };

    window.blockTenant = function(id, fromView) {
        const t = (allTenants || []).find(x => String(x.id) === String(id));
        blockingTenantId = id;
        document.getElementById("blockTenantName").textContent = t ? t.full_name : "this tenant";
        document.getElementById("blockReason").value = "";
        document.getElementById("blockReasonPreset").value = "";
        document.getElementById("blockError").classList.add("d-none");
        if (fromView && viewModal) viewModal.hide();
        setTimeout(() => blockModal && blockModal.show(), fromView ? 250 : 0);
    };

    document.getElementById("blockReasonPreset")?.addEventListener("change", function() {
        const ta = document.getElementById("blockReason");
        if (this.value && this.value !== "__other") ta.value = this.value;
        else if (this.value === "__other") { ta.value = ""; ta.focus(); }
    });

    document.getElementById("blockConfirmBtn")?.addEventListener("click", async function() {
        const reason = document.getElementById("blockReason").value.trim();
        const err = document.getElementById("blockError");
        if (reason.length < 3) { err.textContent = "Please enter the reason for blocking."; err.classList.remove("d-none"); return; }
        this.disabled = true;
        try {
            const r = await API.tenants.block(blockingTenantId, reason);
            if (!r.success) throw new Error(r.message || "Could not block");
            blockModal.hide();
            showToast(r.message || "Tenant blocked", "success");
            await loadTenants();
        } catch (e) { err.textContent = e.message || "Could not block the tenant."; err.classList.remove("d-none"); }
        this.disabled = false;
    });

    // Super admin only: generate a new temporary password and send it to the tenant (WhatsApp / SMS / email).
    window.resetTenantPassword = async function(id, fromView) {
        if (!window.LK_IS_SUPER_ADMIN) { showToast("Only a super admin can reset passwords.", "warning"); return; }
        const t = (allTenants || []).find(x => String(x.id) === String(id));
        const who = t ? t.full_name : 'this tenant';
        const ok = await LKUI.confirm({
            title: `Reset password for ${who}?`,
            body: 'A new temporary password is generated and sent to them by WhatsApp and email. Their current password stops working, they are signed out everywhere, and they must choose a new password when they sign in. You will not see the new password.',
            confirmText: 'Reset and send', tone: 'warn', icon: 'bi-key'
        });
        if (!ok) return;
        try {
            const r = await API.tenants.resetPassword(id);
            if (!r.success) throw new Error(r.message || "Could not reset the password");
            if (fromView && viewModal) viewModal.hide();
            showToast(r.message || "New password sent", "success");
        } catch (e) {
            // "Route not found" = the API server is still running an older build that lacks this endpoint.
            const stale = /route not found/i.test(e.message || '') || e.status === 404 && !/tenant not found/i.test(e.message || '');
            showToast(stale
                ? "The server needs to be updated before passwords can be reset. Deploy the latest backend (check that https://api.livinkey.com/ lists \"admin-reset-password\") and try again."
                : (e.message || "Could not reset the password"), "danger");
        }
    };

    window.unblockTenant = async function(id, fromView) {
        const t = (allTenants || []).find(x => String(x.id) === String(id));
        if (!confirm(`Unblock ${t ? t.full_name : 'this tenant'}? They will be able to log in again.`)) return;
        try {
            const r = await API.tenants.unblock(id);
            if (!r.success) throw new Error(r.message || "Could not unblock");
            if (fromView && viewModal) viewModal.hide();
            showToast(r.message || "Tenant unblocked", "success");
            await loadTenants();
        } catch (e) { showToast(e.message || "Could not unblock the tenant", "danger"); }
    };

    // ============================================
    // REFRESH + DEEP LINKS (?new=1, ?docs=pending, ?q=name)
    // ============================================
    LKUI.onRefresh(() => { documentCacheLoadComplete = false; return loadTenants(); });
    (function deepLinks() {
        const qs = new URLSearchParams(window.location.search);
        if (qs.get('new') === '1' && canAddTenants) {
            setTimeout(() => {
                prepareAddTenantModal();
                bootstrap.Modal.getOrCreateInstance(document.getElementById('addTenantModal')).show();
            }, 250);
            history.replaceState(null, '', 'tenants.html');
        }
        if (qs.get('docs') === 'pending') {
            currentDocFilter = 'pending';
            document.getElementById('pendingDocsFilter')?.classList.add('active');
        }
        const q = qs.get('q');
        if (q) { const el = document.getElementById('tenantSearch'); if (el) { el.value = q; currentFilterType = 'text'; currentFilter = q; } }
    })();

    // ============================================
    // INIT
    // ============================================
    loadTenants();
});