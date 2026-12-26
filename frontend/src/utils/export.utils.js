export const exportToExcel = async (data, fileName = "Report") => {
  if (!data || data.length === 0) {
    return false;
  }

  const [XLSX, fileSaverModule] = await Promise.all([
    import("xlsx"),
    import("file-saver"),
  ]);
  const saveAs = fileSaverModule.saveAs || fileSaverModule.default;

  const worksheet = XLSX.utils.json_to_sheet(data);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, "Report");

  const excelBuffer = XLSX.write(workbook, {
    bookType: "xlsx",
    type: "array",
  });

  const fileData = new Blob([excelBuffer], {
    type:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });

  saveAs(fileData, `${fileName}.xlsx`);
  return true;
};
