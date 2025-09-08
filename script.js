// script.js - unified app logic for index/user/officer pages
// Requires: jsPDF included on pages that call generate PDF (user/officer)

(() => {
  // ---------- Utilities ----------
  const ls = {
    getUsers: () => JSON.parse(localStorage.getItem('lac_users') || 'null') || defaultUsers(),
    setUsers: (u) => localStorage.setItem('lac_users', JSON.stringify(u)),
    getComplaints: () => JSON.parse(localStorage.getItem('lac_complaints') || '[]'),
    setComplaints: (c) => localStorage.setItem('lac_complaints', JSON.stringify(c)),
  };

  function defaultUsers() {
    // Pre-seeded demo users (only set if no users exist)
    const demo = [
      { email: "user1@example.com", password: "1234", role: "user" },
      { email: "user2@example.com", password: "abcd", role: "user" },
      { email: "officer@example.com", password: "admin", role: "officer" }
    ];
    // Only write if not present
    localStorage.setItem('lac_users', JSON.stringify(demo));
    return demo;
  }

  function showToast(msg, timeout = 3500) {
    const t = document.getElementById('toast');
    if(!t) return;
    t.textContent = msg;
    t.style.display = 'block';
    setTimeout(() => { t.style.display = 'none'; }, timeout);
  }

  function validateEmail(e) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
  }

  // ---------- Auth: index.html ----------
  function setupLogin() {
    const loginForm = document.getElementById('loginForm');
    if(!loginForm) return;

    // Ensure demo users exist
    ls.getUsers();

    loginForm.addEventListener('submit', (ev) => {
      ev.preventDefault();
      const email = document.getElementById('email').value.trim();
      const password = document.getElementById('password').value.trim();
      const msgEl = document.getElementById('loginMsg');

      msgEl.textContent = '';
      if(!validateEmail(email)) return msgEl.textContent = 'Please enter a valid email.';
      if(password.length < 4) return msgEl.textContent = 'Password must be at least 4 characters.';

      const users = ls.getUsers();
      const found = users.find(u => u.email.toLowerCase() === email.toLowerCase() && u.password === password);
      if(found) {
        msgEl.style.color = '#b7f3d8';
        msgEl.textContent = '✅ Login successful — redirecting...';
        // Save current user in sessionStorage
        sessionStorage.setItem('lac_current', JSON.stringify({ email: found.email, role: found.role }));
        setTimeout(() => {
          if(found.role === 'user') window.location.href = 'user.html';
          else if(found.role === 'officer') window.location.href = 'officer.html';
        }, 700);
      } else {
        msgEl.style.color = '#ffb4b4';
        msgEl.textContent = '❌ Invalid email or password!';
      }
    });

    // Signup logic
    const signupForm = document.getElementById('signupForm');
    if(signupForm) {
      signupForm.addEventListener('submit', (ev) => {
        ev.preventDefault();
        const email = document.getElementById('suEmail').value.trim();
        const password = document.getElementById('suPassword').value.trim();
        const role = document.getElementById('suRole').value;
        const msgEl = document.getElementById('signupMsg');
        msgEl.textContent = '';

        if(!validateEmail(email)) return msgEl.textContent = 'Please enter a valid email.';
        if(password.length < 6) return msgEl.textContent = 'Password must be at least 6 characters.';

        const users = ls.getUsers();
        if(users.find(u => u.email.toLowerCase() === email.toLowerCase())) {
          return msgEl.textContent = 'An account with that email already exists.';
        }

        users.push({ email, password, role });
        ls.setUsers(users);
        showToast('Account created — you can now sign in.');
        document.getElementById('signupForm').reset();
        document.getElementById('signupModal').style.display = 'none';
      });
    }
  }

  // ---------- User page ----------
  function setupUserPage() {
    const form = document.getElementById('complaintForm');
    if(!form) return;

    // show current user email
    const cur = JSON.parse(sessionStorage.getItem('lac_current') || 'null');
    if(cur && cur.email) {
      const lab = document.getElementById('userEmailLabel');
      if(lab) lab.textContent = cur.email;
    }

    form.addEventListener('submit', (ev) => {
      ev.preventDefault();
      const f = ev.target;
      const complaint = {
        id: Date.now(),
        name: f.name.value.trim(),
        mobile: f.mobile.value.trim(),
        location: f.location.value.trim(),
        category: f.category.value,
        description: f.description.value.trim(),
        submittedBy: cur ? cur.email : 'anonymous',
        createdAt: new Date().toISOString()
      };

      // Validate
      if(!complaint.name || !complaint.mobile || !complaint.location || !complaint.description) {
        return document.getElementById('formMsg').textContent = 'Please fill all fields.';
      }
      if(!/^\d{7,15}$/.test(complaint.mobile)) {
        return document.getElementById('formMsg').textContent = 'Enter a valid mobile number (7-15 digits).';
      }

      // persist
      const arr = ls.getComplaints();
      arr.push(complaint);
      ls.setComplaints(arr);

      // generate PDF for user
      try { generateUserPDF(complaint); } catch(e){ console.warn('PDF error',e); }

      showToast('✅ Complaint submitted — PDF downloaded.');
      f.reset();
      document.getElementById('formMsg').textContent = '';
    });
  }

  // ---------- Officer page ----------
  function setupOfficerPage() {
    const table = document.querySelector('#complaintsTable tbody');
    if(!table) return;

    const search = document.getElementById('searchInput');
    const filterCat = document.getElementById('filterCategory');
    const exportBtn = document.getElementById('exportAllBtn');
    const paginationEl = document.getElementById('pagination');

    let complaints = ls.getComplaints();
    let page = 1;
    const perPage = 8;

    function render() {
      complaints = ls.getComplaints();
      let q = (search && search.value.trim().toLowerCase()) || '';
      const cat = (filterCat && filterCat.value) || '';

      let filtered = complaints.filter(c => {
        if(cat && c.category !== cat) return false;
        if(!q) return true;
        return (c.name || '').toLowerCase().includes(q) ||
               (c.location || '').toLowerCase().includes(q) ||
               (c.category || '').toLowerCase().includes(q) ||
               (c.description || '').toLowerCase().includes(q);
      });

      // pagination
      const total = filtered.length;
      const pages = Math.max(1, Math.ceil(total / perPage));
      if(page > pages) page = pages;

      const start = (page - 1) * perPage;
      const pageItems = filtered.slice(start, start + perPage);

      table.innerHTML = '';
      pageItems.forEach((c, i) => {
        const tr = document.createElement('tr');
        tr.innerHTML = `
          <td>${escapeHtml(c.name)}</td>
          <td>${escapeHtml(c.mobile)}</td>
          <td>${escapeHtml(c.location)}</td>
          <td>${escapeHtml(c.category)}</td>
          <td style="max-width:320px">${escapeHtml(c.description)}</td>
          <td>
            <button class="pdf-btn small" data-id="${c.id}">Download</button>
            <button class="remove-btn small" data-id="${c.id}">Remove</button>
          </td>
        `;
        table.appendChild(tr);
      });

      // attach actions
      document.querySelectorAll('.pdf-btn.small').forEach(btn => {
        btn.onclick = () => {
          const id = Number(btn.getAttribute('data-id'));
          const comp = complaints.find(x => x.id === id);
          if(comp) generateUserPDF(comp);
        };
      });
      document.querySelectorAll('.remove-btn.small').forEach(btn => {
        btn.onclick = () => {
          const id = Number(btn.getAttribute('data-id'));
          if(confirm('Remove this complaint?')) {
            const arr = ls.getComplaints().filter(x => x.id !== id);
            ls.setComplaints(arr);
            showToast('Complaint removed.');
            render();
          }
        };
      });

      // pagination UI
      paginationEl.innerHTML = '';
      for(let p=1;p<=pages;p++){
        const b = document.createElement('button');
        b.textContent = p;
        b.className = 'secondary';
        if(p === page) { b.style.opacity = 0.9; b.disabled = true; }
        b.onclick = () => { page = p; render(); };
        paginationEl.appendChild(b);
      }
    }

    // search/filter events
    if(search) search.addEventListener('input', () => { page = 1; render(); });
    if(filterCat) filterCat.addEventListener('change', () => { page = 1; render(); });

    if(exportBtn) exportBtn.addEventListener('click', () => {
      const comps = ls.getComplaints();
      if(!comps.length) return showToast('No complaints to export.');
      generateBulkPDF(comps);
    });

    render();
  }

  // ---------- PDF functions (uses jsPDF) ----------
  function generateUserPDF(c) {
    // only run where jsPDF is available
    if(typeof window.jspdf === 'undefined' && typeof window.jsPDF === 'undefined') {
      // try to use window.jspdf if loaded as UMD, else window.jsPDF
      if(!window.jspdf && !window.jsPDF) {
        showToast('PDF library not loaded.');
        return;
      }
    }

    // support both UMD and classic
    let doc;
    try {
      if(window.jspdf && window.jspdf.jsPDF) doc = new window.jspdf.jsPDF();
      else if(window.jsPDF) doc = new window.jsPDF();
      else doc = new window.jspdf.jsPDF();
    } catch(e) { doc = new (window.jsPDF || window.jspdf.jsPDF)(); }

    doc.setFont("helvetica", "bold");
    doc.setFontSize(18);
    doc.text("Local Area Complaint Report", 20, 20);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(12);
    doc.text(`Name: ${c.name}`, 20, 36);
    doc.text(`Mobile: ${c.mobile}`, 20, 46);
    doc.text(`Address: ${c.location}`, 20, 56);
    doc.text(`Category: ${c.category}`, 20, 66);
    doc.text(`Submitted By: ${c.submittedBy || 'N/A'}`, 20, 76);
    doc.text(`Date: ${new Date(c.createdAt).toLocaleString()}`, 20, 86);

    doc.text("Complaint:", 20, 102);
    doc.text(doc.splitTextToSize(c.description, 170), 20, 112);

    doc.save(`Complaint_${sanitizeFilename(c.name)}_${c.id || Date.now()}.pdf`);
  }

  function generateBulkPDF(list) {
    // create one PDF concatenating complaints
    let doc;
    if(window.jspdf && window.jspdf.jsPDF) doc = new window.jspdf.jsPDF();
    else if(window.jsPDF) doc = new window.jsPDF();
    else doc = new (window.jsPDF || window.jspdf.jsPDF)();

    doc.setFontSize(16);
    let y = 18;
    list.forEach((c, idx) => {
      if(idx !== 0) {
        doc.addPage();
        y = 18;
      }
      doc.setFont("helvetica", "bold");
      doc.text("Local Area Complaint Report", 20, y); y += 8;

      doc.setFont("helvetica", "normal");
      doc.setFontSize(12);
      doc.text(`Name: ${c.name}`, 20, y+=12);
      doc.text(`Mobile: ${c.mobile}`, 20, y+=10);
      doc.text(`Address: ${c.location}`, 20, y+=10);
      doc.text(`Category: ${c.category}`, 20, y+=10);
      doc.text(`Submitted By: ${c.submittedBy || 'N/A'}`, 20, y+=10);
      doc.text(`Date: ${new Date(c.createdAt).toLocaleString()}`, 20, y+=10);

      doc.text("Complaint:", 20, y+=12);
      doc.text(doc.splitTextToSize(c.description, 170), 20, y+=8);
    });

    doc.save(`All_Complaints_${Date.now()}.pdf`);
  }

  // ---------- helpers ----------
  function escapeHtml(s) {
    if(!s) return '';
    return String(s)
      .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
      .replace(/"/g,'&quot;').replace(/'/g,'&#39;');
  }
  function sanitizeFilename(s) {
    return (s||'file').replace(/[^a-z0-9_\-]/gi,'_').slice(0,120);
  }

  // ---------- bootstrap on DOMContentLoaded ----------
  document.addEventListener('DOMContentLoaded', () => {
    setupLogin();
    setupUserPage();
    setupOfficerPage();
  });

  // expose showToast globally (index inline uses it)
  window.showToast = showToast;
  window.generateUserPDF = generateUserPDF;
})();
