import { exportToExcel } from '@/lib/helpers';

export const excelService = {
  export(data, filename, headers) {
    return exportToExcel(data, filename, headers);
  }
};
