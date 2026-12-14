// Preview a generated model without adding it to the user's library.
exports.previewPart = async function previewPart(page, kind='box') {
  await page.locator('#part-kind').selectOption(kind);
  await page.locator('#part-preview').click();
  await page.waitForFunction(()=>document.querySelector('#library-home').hidden &&
    document.querySelector('#loading').hidden && !document.querySelector('#edit-part').hidden);
};
