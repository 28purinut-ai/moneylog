document.addEventListener('DOMContentLoaded', () => {
  const typeInputs = document.querySelectorAll('input[name="kind"]');
  const categorySelect = document.querySelector('#category');
  const incomeCategories = ['เงินเดือน', 'งานพิเศษ', 'ขายของ', 'อื่น ๆ'];
  const expenseCategories = ['อาหาร', 'เดินทาง', 'ของใช้', 'การศึกษา', 'บิล/ค่าน้ำไฟ', 'สุขภาพ', 'อื่น ๆ'];

  function updateCategories() {
    if (!categorySelect) return;
    const selectedType = document.querySelector('input[name="kind"]:checked')?.value || 'income';
    const oldValue = categorySelect.value;
    const allowed = selectedType === 'income' ? incomeCategories : expenseCategories;
    categorySelect.replaceChildren(...allowed.map((name) => {
      const option = document.createElement('option');
      option.value = name;
      option.textContent = name;
      return option;
    }));
    categorySelect.value = allowed.includes(oldValue) ? oldValue : allowed[0];
  }

  typeInputs.forEach((input) => input.addEventListener('change', updateCategories));
  updateCategories();

  // Prevent accidental double submission while a record is being saved.
  document.querySelectorAll('.transaction-form').forEach((form) => {
    form.addEventListener('submit', () => {
      const submit = form.querySelector('button[type="submit"]');
      if (submit) {
        submit.disabled = true;
        submit.innerHTML = 'กำลังบันทึก...';
      }
    });
  });
});
