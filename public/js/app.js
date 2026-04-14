function formatPKR(amount) {
  return 'PKR ' + Number(amount).toLocaleString('en-PK');
}

document.addEventListener('DOMContentLoaded', () => {
  // Format all price elements
  document.querySelectorAll('.fmt-price').forEach(el => {
    const val = parseFloat(el.dataset.value || el.textContent);
    if (!isNaN(val)) el.textContent = formatPKR(val);
  });

  // Pay installment buttons
  document.querySelectorAll('.btn-pay').forEach(btn => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.id;
      if (!confirm('Mark this installment as Paid?')) return;
      try {
        const res = await fetch(`/installments/${id}/pay`, { method: 'POST' });
        const data = await res.json();
        if (data.success) {
          location.reload();
        } else {
          alert('Failed to mark as paid');
        }
      } catch (err) {
        alert('Error: ' + err.message);
      }
    });
  });

  // Close offcanvas sidebar when a nav link is clicked (mobile)
  const offcanvasEl = document.getElementById('sidebarOffcanvas');
  if (offcanvasEl) {
    offcanvasEl.querySelectorAll('.nav-link').forEach(link => {
      link.addEventListener('click', () => {
        const offcanvas = bootstrap.Offcanvas.getInstance(offcanvasEl);
        if (offcanvas) offcanvas.hide();
      });
    });
  }
});
