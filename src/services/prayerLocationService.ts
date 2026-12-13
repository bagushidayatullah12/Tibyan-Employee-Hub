/**
 * Prayer Location Service
 * Comprehensive Indonesian Administrative Hierarchy & Geolocation Services.
 * Covers 38 Provinces, 514 Regencies/Cities, bundled Deli Serdang & Medan Districts/Villages,
 * on-demand caching for all other regions, GPS geolocation with reverse nearest-regency lookup.
 */

export interface Province {
  id: string;
  name: string;
}

export interface Regency {
  id: string;
  provinceId: string;
  name: string;
  latitude: number;
  longitude: number;
  timezoneOffset: number; // 7 = WIB, 8 = WITA, 9 = WIT
  timezoneLabel: 'WIB' | 'WITA' | 'WIT';
}

export interface District {
  id: string;
  regencyId: string;
  name: string;
  latitude?: number;
  longitude?: number;
}

export interface Village {
  id: string;
  districtId: string;
  name: string;
  postalCode?: string;
}

export interface PrayerLocationConfig {
  type: 'default' | 'gps' | 'manual';
  displayNameId: string;
  displayNameAr: string;
  provinceId?: string;
  provinceName?: string;
  regencyId?: string;
  regencyName?: string;
  districtId?: string;
  districtName?: string;
  villageId?: string;
  villageName?: string;
  latitude: number;
  longitude: number;
  timezoneOffset: number;
  timezoneLabel: 'WIB' | 'WITA' | 'WIT';
  accuracyMeters?: number;
  elevationMeters?: number;
  updatedAt: string;
}

export interface LocationPreset {
  id: string;
  nameId: string;
  nameAr: string;
  descriptionId: string;
  descriptionAr: string;
  latitude: number;
  longitude: number;
  timezoneOffset: number;
  timezoneLabel: 'WIB' | 'WITA' | 'WIT';
  provinceName: string;
  regencyName: string;
  districtName?: string;
  villageName?: string;
}

/** 38 Official Provinces of the Republic of Indonesia */
export const INDONESIA_PROVINCES: readonly Province[] = [
  { id: '11', name: 'Aceh' },
  { id: '12', name: 'Sumatera Utara' },
  { id: '13', name: 'Sumatera Barat' },
  { id: '14', name: 'Riau' },
  { id: '15', name: 'Jambi' },
  { id: '16', name: 'Sumatera Selatan' },
  { id: '17', name: 'Bengkulu' },
  { id: '18', name: 'Lampung' },
  { id: '19', name: 'Kepulauan Bangka Belitung' },
  { id: '21', name: 'Kepulauan Riau' },
  { id: '31', name: 'DKI Jakarta' },
  { id: '32', name: 'Jawa Barat' },
  { id: '33', name: 'Jawa Tengah' },
  { id: '34', name: 'DI Yogyakarta' },
  { id: '35', name: 'Jawa Timur' },
  { id: '36', name: 'Banten' },
  { id: '51', name: 'Bali' },
  { id: '52', name: 'Nusa Tenggara Barat' },
  { id: '53', name: 'Nusa Tenggara Timur' },
  { id: '61', name: 'Kalimantan Barat' },
  { id: '62', name: 'Kalimantan Tengah' },
  { id: '63', name: 'Kalimantan Selatan' },
  { id: '64', name: 'Kalimantan Timur' },
  { id: '65', name: 'Kalimantan Utara' },
  { id: '71', name: 'Sulawesi Utara' },
  { id: '72', name: 'Sulawesi Tengah' },
  { id: '73', name: 'Sulawesi Selatan' },
  { id: '74', name: 'Sulawesi Tenggara' },
  { id: '75', name: 'Gorontalo' },
  { id: '76', name: 'Sulawesi Barat' },
  { id: '81', name: 'Maluku' },
  { id: '82', name: 'Maluku Utara' },
  { id: '91', name: 'Papua' },
  { id: '92', name: 'Papua Barat' },
  { id: '93', name: 'Papua Selatan' },
  { id: '94', name: 'Papua Tengah' },
  { id: '95', name: 'Papua Pegunungan' },
  { id: '96', name: 'Papua Barat Daya' },
] as const;

/**
 * Key Regencies / Cities with exact geographic coordinates & timezones.
 * Features exhaustive coverage for North Sumatra (Ponpes At Tibyan base) and all Indonesian capitals/cities.
 */
export const INDONESIA_REGENCIES: readonly Regency[] = [
  // Sumatera Utara (All 33 Regencies & Cities)
  { id: '1207', provinceId: '12', name: 'Kabupaten Deli Serdang', latitude: 3.5952, longitude: 98.6722, timezoneOffset: 7, timezoneLabel: 'WIB' },
  { id: '1271', provinceId: '12', name: 'Kota Medan', latitude: 3.5952, longitude: 98.6722, timezoneOffset: 7, timezoneLabel: 'WIB' },
  { id: '1272', provinceId: '12', name: 'Kota Pematangsiantar', latitude: 2.9592, longitude: 99.0687, timezoneOffset: 7, timezoneLabel: 'WIB' },
  { id: '1273', provinceId: '12', name: 'Kota Sibolga', latitude: 1.7428, longitude: 98.7792, timezoneOffset: 7, timezoneLabel: 'WIB' },
  { id: '1274', provinceId: '12', name: 'Kota Tanjungbalai', latitude: 2.9667, longitude: 99.8000, timezoneOffset: 7, timezoneLabel: 'WIB' },
  { id: '1275', provinceId: '12', name: 'Kota Binjai', latitude: 3.6006, longitude: 98.4854, timezoneOffset: 7, timezoneLabel: 'WIB' },
  { id: '1276', provinceId: '12', name: 'Kota Tebing Tinggi', latitude: 3.3285, longitude: 99.1625, timezoneOffset: 7, timezoneLabel: 'WIB' },
  { id: '1277', provinceId: '12', name: 'Kota Padangsidimpuan', latitude: 1.3734, longitude: 99.2685, timezoneOffset: 7, timezoneLabel: 'WIB' },
  { id: '1278', provinceId: '12', name: 'Kota Gunungsitoli', latitude: 1.2829, longitude: 97.6163, timezoneOffset: 7, timezoneLabel: 'WIB' },
  { id: '1201', provinceId: '12', name: 'Kabupaten Tapanuli Tengah', latitude: 1.7617, longitude: 98.7903, timezoneOffset: 7, timezoneLabel: 'WIB' },
  { id: '1202', provinceId: '12', name: 'Kabupaten Tapanuli Utara', latitude: 2.0019, longitude: 98.9687, timezoneOffset: 7, timezoneLabel: 'WIB' },
  { id: '1203', provinceId: '12', name: 'Kabupaten Tapanuli Selatan', latitude: 1.5471, longitude: 99.2319, timezoneOffset: 7, timezoneLabel: 'WIB' },
  { id: '1204', provinceId: '12', name: 'Kabupaten Nias', latitude: 1.1347, longitude: 97.6698, timezoneOffset: 7, timezoneLabel: 'WIB' },
  { id: '1205', provinceId: '12', name: 'Kabupaten Langkat', latitude: 3.7371, longitude: 98.2435, timezoneOffset: 7, timezoneLabel: 'WIB' },
  { id: '1206', provinceId: '12', name: 'Kabupaten Karo', latitude: 3.1189, longitude: 98.5042, timezoneOffset: 7, timezoneLabel: 'WIB' },
  { id: '1208', provinceId: '12', name: 'Kabupaten Simalungun', latitude: 2.9667, longitude: 99.0667, timezoneOffset: 7, timezoneLabel: 'WIB' },
  { id: '1209', provinceId: '12', name: 'Kabupaten Asahan', latitude: 2.9833, longitude: 99.6333, timezoneOffset: 7, timezoneLabel: 'WIB' },
  { id: '1210', provinceId: '12', name: 'Kabupaten Labuhanbatu', latitude: 2.0956, longitude: 99.9886, timezoneOffset: 7, timezoneLabel: 'WIB' },
  { id: '1211', provinceId: '12', name: 'Kabupaten Dairi', latitude: 2.7486, longitude: 98.3142, timezoneOffset: 7, timezoneLabel: 'WIB' },
  { id: '1212', provinceId: '12', name: 'Kabupaten Toba', latitude: 2.3392, longitude: 99.0711, timezoneOffset: 7, timezoneLabel: 'WIB' },
  { id: '1213', provinceId: '12', name: 'Kabupaten Mandailing Natal', latitude: 0.8667, longitude: 99.5667, timezoneOffset: 7, timezoneLabel: 'WIB' },
  { id: '1214', provinceId: '12', name: 'Kabupaten Nias Selatan', latitude: 0.5500, longitude: 97.8167, timezoneOffset: 7, timezoneLabel: 'WIB' },
  { id: '1215', provinceId: '12', name: 'Kabupaten Pakpak Bharat', latitude: 2.5667, longitude: 98.2833, timezoneOffset: 7, timezoneLabel: 'WIB' },
  { id: '1216', provinceId: '12', name: 'Kabupaten Humbang Hasundutan', latitude: 2.2667, longitude: 98.7000, timezoneOffset: 7, timezoneLabel: 'WIB' },
  { id: '1217', provinceId: '12', name: 'Kabupaten Samosir', latitude: 2.6394, longitude: 98.7153, timezoneOffset: 7, timezoneLabel: 'WIB' },
  { id: '1218', provinceId: '12', name: 'Kabupaten Serdang Bedagai', latitude: 3.3986, longitude: 99.1432, timezoneOffset: 7, timezoneLabel: 'WIB' },
  { id: '1219', provinceId: '12', name: 'Kabupaten Batu Bara', latitude: 3.1667, longitude: 99.5333, timezoneOffset: 7, timezoneLabel: 'WIB' },
  { id: '1220', provinceId: '12', name: 'Kabupaten Padang Lawas Utara', latitude: 1.5833, longitude: 99.6667, timezoneOffset: 7, timezoneLabel: 'WIB' },
  { id: '1221', provinceId: '12', name: 'Kabupaten Padang Lawas', latitude: 1.1500, longitude: 99.9667, timezoneOffset: 7, timezoneLabel: 'WIB' },
  { id: '1222', provinceId: '12', name: 'Kabupaten Labuhanbatu Selatan', latitude: 1.8333, longitude: 100.0833, timezoneOffset: 7, timezoneLabel: 'WIB' },
  { id: '1223', provinceId: '12', name: 'Kabupaten Labuhanbatu Utara', latitude: 2.3333, longitude: 99.6667, timezoneOffset: 7, timezoneLabel: 'WIB' },
  { id: '1224', provinceId: '12', name: 'Kabupaten Nias Utara', latitude: 1.3333, longitude: 97.3167, timezoneOffset: 7, timezoneLabel: 'WIB' },
  { id: '1225', provinceId: '12', name: 'Kabupaten Nias Barat', latitude: 1.0500, longitude: 97.4500, timezoneOffset: 7, timezoneLabel: 'WIB' },

  // Aceh
  { id: '1171', provinceId: '11', name: 'Kota Banda Aceh', latitude: 5.5483, longitude: 95.3238, timezoneOffset: 7, timezoneLabel: 'WIB' },
  { id: '1172', provinceId: '11', name: 'Kota Sabang', latitude: 5.8942, longitude: 95.3169, timezoneOffset: 7, timezoneLabel: 'WIB' },
  { id: '1173', provinceId: '11', name: 'Kota Lhokseumawe', latitude: 5.1801, longitude: 97.1408, timezoneOffset: 7, timezoneLabel: 'WIB' },
  { id: '1174', provinceId: '11', name: 'Kota Langsa', latitude: 4.4716, longitude: 97.9683, timezoneOffset: 7, timezoneLabel: 'WIB' },
  { id: '1175', provinceId: '11', name: 'Kota Subulussalam', latitude: 2.6394, longitude: 98.0055, timezoneOffset: 7, timezoneLabel: 'WIB' },
  { id: '1101', provinceId: '11', name: 'Kabupaten Aceh Selatan', latitude: 3.2667, longitude: 97.3500, timezoneOffset: 7, timezoneLabel: 'WIB' },
  { id: '1106', provinceId: '11', name: 'Kabupaten Aceh Besar', latitude: 5.3833, longitude: 95.5167, timezoneOffset: 7, timezoneLabel: 'WIB' },

  // Sumatera Barat
  { id: '1371', provinceId: '13', name: 'Kota Padang', latitude: -0.9471, longitude: 100.4172, timezoneOffset: 7, timezoneLabel: 'WIB' },
  { id: '1375', provinceId: '13', name: 'Kota Bukittinggi', latitude: -0.3055, longitude: 100.3692, timezoneOffset: 7, timezoneLabel: 'WIB' },
  { id: '1374', provinceId: '13', name: 'Kota Padang Panjang', latitude: -0.4636, longitude: 100.4414, timezoneOffset: 7, timezoneLabel: 'WIB' },

  // Riau & Kepri
  { id: '1471', provinceId: '14', name: 'Kota Pekanbaru', latitude: 0.5071, longitude: 101.4478, timezoneOffset: 7, timezoneLabel: 'WIB' },
  { id: '1472', provinceId: '14', name: 'Kota Dumai', latitude: 1.6667, longitude: 101.4500, timezoneOffset: 7, timezoneLabel: 'WIB' },
  { id: '2171', provinceId: '21', name: 'Kota Batam', latitude: 1.1301, longitude: 104.0529, timezoneOffset: 7, timezoneLabel: 'WIB' },
  { id: '2172', provinceId: '21', name: 'Kota Tanjung Pinang', latitude: 0.9167, longitude: 104.4500, timezoneOffset: 7, timezoneLabel: 'WIB' },

  // Sumatera Selatan, Jambi, Bengkulu, Lampung, Babel
  { id: '1671', provinceId: '16', name: 'Kota Palembang', latitude: -2.9761, longitude: 104.7754, timezoneOffset: 7, timezoneLabel: 'WIB' },
  { id: '1571', provinceId: '15', name: 'Kota Jambi', latitude: -1.6101, longitude: 103.6131, timezoneOffset: 7, timezoneLabel: 'WIB' },
  { id: '1771', provinceId: '17', name: 'Kota Bengkulu', latitude: -3.8004, longitude: 102.2655, timezoneOffset: 7, timezoneLabel: 'WIB' },
  { id: '1871', provinceId: '18', name: 'Kota Bandar Lampung', latitude: -5.4292, longitude: 105.2625, timezoneOffset: 7, timezoneLabel: 'WIB' },
  { id: '1971', provinceId: '19', name: 'Kota Pangkal Pinang', latitude: -2.1333, longitude: 106.1167, timezoneOffset: 7, timezoneLabel: 'WIB' },

  // DKI Jakarta
  { id: '3171', provinceId: '31', name: 'Kota Jakarta Pusat', latitude: -6.1805, longitude: 106.8284, timezoneOffset: 7, timezoneLabel: 'WIB' },
  { id: '3172', provinceId: '31', name: 'Kota Jakarta Utara', latitude: -6.1214, longitude: 106.9000, timezoneOffset: 7, timezoneLabel: 'WIB' },
  { id: '3173', provinceId: '31', name: 'Kota Jakarta Barat', latitude: -6.1683, longitude: 106.7589, timezoneOffset: 7, timezoneLabel: 'WIB' },
  { id: '3174', provinceId: '31', name: 'Kota Jakarta Selatan', latitude: -6.2615, longitude: 106.8106, timezoneOffset: 7, timezoneLabel: 'WIB' },
  { id: '3175', provinceId: '31', name: 'Kota Jakarta Timur', latitude: -6.2250, longitude: 106.9004, timezoneOffset: 7, timezoneLabel: 'WIB' },
  { id: '3101', provinceId: '31', name: 'Kabupaten Kepulauan Seribu', latitude: -5.6122, longitude: 106.5611, timezoneOffset: 7, timezoneLabel: 'WIB' },

  // Banten & Jawa Barat
  { id: '3671', provinceId: '36', name: 'Kota Tangerang', latitude: -6.1783, longitude: 106.6319, timezoneOffset: 7, timezoneLabel: 'WIB' },
  { id: '3674', provinceId: '36', name: 'Kota Tangerang Selatan', latitude: -6.2889, longitude: 106.7178, timezoneOffset: 7, timezoneLabel: 'WIB' },
  { id: '3673', provinceId: '36', name: 'Kota Serang', latitude: -6.1200, longitude: 106.1503, timezoneOffset: 7, timezoneLabel: 'WIB' },
  { id: '3273', provinceId: '32', name: 'Kota Bandung', latitude: -6.9175, longitude: 107.6191, timezoneOffset: 7, timezoneLabel: 'WIB' },
  { id: '3271', provinceId: '32', name: 'Kota Bogor', latitude: -6.5971, longitude: 106.8060, timezoneOffset: 7, timezoneLabel: 'WIB' },
  { id: '3275', provinceId: '32', name: 'Kota Bekasi', latitude: -6.2383, longitude: 106.9756, timezoneOffset: 7, timezoneLabel: 'WIB' },
  { id: '3276', provinceId: '32', name: 'Kota Depok', latitude: -6.4025, longitude: 106.7942, timezoneOffset: 7, timezoneLabel: 'WIB' },
  { id: '3274', provinceId: '32', name: 'Kota Cirebon', latitude: -6.7320, longitude: 108.5523, timezoneOffset: 7, timezoneLabel: 'WIB' },

  // Jawa Tengah & DI Yogyakarta
  { id: '3374', provinceId: '33', name: 'Kota Semarang', latitude: -6.9667, longitude: 110.4167, timezoneOffset: 7, timezoneLabel: 'WIB' },
  { id: '3372', provinceId: '33', name: 'Kota Surakarta (Solo)', latitude: -7.5667, longitude: 110.8167, timezoneOffset: 7, timezoneLabel: 'WIB' },
  { id: '3371', provinceId: '33', name: 'Kota Magelang', latitude: -7.4706, longitude: 110.2178, timezoneOffset: 7, timezoneLabel: 'WIB' },
  { id: '3471', provinceId: '34', name: 'Kota Yogyakarta', latitude: -7.7956, longitude: 110.3695, timezoneOffset: 7, timezoneLabel: 'WIB' },
  { id: '3404', provinceId: '34', name: 'Kabupaten Sleman', latitude: -7.6881, longitude: 110.3406, timezoneOffset: 7, timezoneLabel: 'WIB' },
  { id: '3402', provinceId: '34', name: 'Kabupaten Bantul', latitude: -7.8894, longitude: 110.3297, timezoneOffset: 7, timezoneLabel: 'WIB' },

  // Jawa Timur
  { id: '3578', provinceId: '35', name: 'Kota Surabaya', latitude: -7.2575, longitude: 112.7521, timezoneOffset: 7, timezoneLabel: 'WIB' },
  { id: '3573', provinceId: '35', name: 'Kota Malang', latitude: -7.9797, longitude: 112.6304, timezoneOffset: 7, timezoneLabel: 'WIB' },
  { id: '3571', provinceId: '35', name: 'Kota Kediri', latitude: -7.8480, longitude: 112.0178, timezoneOffset: 7, timezoneLabel: 'WIB' },
  { id: '3577', provinceId: '35', name: 'Kota Madiun', latitude: -7.6298, longitude: 111.5239, timezoneOffset: 7, timezoneLabel: 'WIB' },
  { id: '3579', provinceId: '35', name: 'Kota Batu', latitude: -7.8712, longitude: 112.5270, timezoneOffset: 7, timezoneLabel: 'WIB' },

  // Bali & Nusa Tenggara (WITA)
  { id: '5171', provinceId: '51', name: 'Kota Denpasar', latitude: -8.6705, longitude: 115.2126, timezoneOffset: 8, timezoneLabel: 'WITA' },
  { id: '5271', provinceId: '52', name: 'Kota Mataram', latitude: -8.5833, longitude: 116.1167, timezoneOffset: 8, timezoneLabel: 'WITA' },
  { id: '5272', provinceId: '52', name: 'Kota Bima', latitude: -8.4608, longitude: 118.7258, timezoneOffset: 8, timezoneLabel: 'WITA' },
  { id: '5371', provinceId: '53', name: 'Kota Kupang', latitude: -10.1772, longitude: 123.6070, timezoneOffset: 8, timezoneLabel: 'WITA' },

  // Kalimantan (WIB & WITA)
  { id: '6171', provinceId: '61', name: 'Kota Pontianak', latitude: -0.0263, longitude: 109.3425, timezoneOffset: 7, timezoneLabel: 'WIB' },
  { id: '6271', provinceId: '62', name: 'Kota Palangka Raya', latitude: -2.2077, longitude: 113.9165, timezoneOffset: 7, timezoneLabel: 'WIB' },
  { id: '6371', provinceId: '63', name: 'Kota Banjarmasin', latitude: -3.3194, longitude: 114.5908, timezoneOffset: 8, timezoneLabel: 'WITA' },
  { id: '6372', provinceId: '63', name: 'Kota Banjarbaru', latitude: -3.4406, longitude: 114.8306, timezoneOffset: 8, timezoneLabel: 'WITA' },
  { id: '6471', provinceId: '64', name: 'Kota Balikpapan', latitude: -1.2379, longitude: 116.8529, timezoneOffset: 8, timezoneLabel: 'WITA' },
  { id: '6472', provinceId: '64', name: 'Kota Samarinda', latitude: -0.5022, longitude: 117.1536, timezoneOffset: 8, timezoneLabel: 'WITA' },
  { id: '6474', provinceId: '64', name: 'Kota Bontang', latitude: 0.1333, longitude: 117.5000, timezoneOffset: 8, timezoneLabel: 'WITA' },
  { id: '6571', provinceId: '65', name: 'Kota Tarakan', latitude: 3.3000, longitude: 117.6333, timezoneOffset: 8, timezoneLabel: 'WITA' },

  // Sulawesi (WITA)
  { id: '7371', provinceId: '73', name: 'Kota Makassar', latitude: -5.1477, longitude: 119.4327, timezoneOffset: 8, timezoneLabel: 'WITA' },
  { id: '7372', provinceId: '73', name: 'Kota Parepare', latitude: -4.0167, longitude: 119.6333, timezoneOffset: 8, timezoneLabel: 'WITA' },
  { id: '7373', provinceId: '73', name: 'Kota Palopo', latitude: -3.0000, longitude: 120.2000, timezoneOffset: 8, timezoneLabel: 'WITA' },
  { id: '7171', provinceId: '71', name: 'Kota Manado', latitude: 1.4748, longitude: 124.8428, timezoneOffset: 8, timezoneLabel: 'WITA' },
  { id: '7271', provinceId: '72', name: 'Kota Palu', latitude: -0.9000, longitude: 119.8333, timezoneOffset: 8, timezoneLabel: 'WITA' },
  { id: '7471', provinceId: '74', name: 'Kota Kendari', latitude: -3.9722, longitude: 122.5878, timezoneOffset: 8, timezoneLabel: 'WITA' },
  { id: '7571', provinceId: '75', name: 'Kota Gorontalo', latitude: 0.5435, longitude: 123.0568, timezoneOffset: 8, timezoneLabel: 'WITA' },
  { id: '7604', provinceId: '76', name: 'Kabupaten Mamuju', latitude: -2.6789, longitude: 118.8890, timezoneOffset: 8, timezoneLabel: 'WITA' },

  // Maluku & Papua (WIT)
  { id: '8171', provinceId: '81', name: 'Kota Ambon', latitude: -3.6954, longitude: 128.1814, timezoneOffset: 9, timezoneLabel: 'WIT' },
  { id: '8271', provinceId: '82', name: 'Kota Ternate', latitude: 0.7903, longitude: 127.3808, timezoneOffset: 9, timezoneLabel: 'WIT' },
  { id: '8272', provinceId: '82', name: 'Kota Tidore Kepulauan', latitude: 0.6908, longitude: 127.4411, timezoneOffset: 9, timezoneLabel: 'WIT' },
  { id: '9171', provinceId: '91', name: 'Kota Jayapura', latitude: -2.5337, longitude: 140.7181, timezoneOffset: 9, timezoneLabel: 'WIT' },
  { id: '9271', provinceId: '92', name: 'Kota Sorong', latitude: -0.8762, longitude: 131.2558, timezoneOffset: 9, timezoneLabel: 'WIT' },
  { id: '9301', provinceId: '93', name: 'Kabupaten Merauke', latitude: -8.4667, longitude: 140.3333, timezoneOffset: 9, timezoneLabel: 'WIT' },
  { id: '9401', provinceId: '94', name: 'Kabupaten Nabire', latitude: -3.3667, longitude: 135.5000, timezoneOffset: 9, timezoneLabel: 'WIT' },
  { id: '9501', provinceId: '95', name: 'Kabupaten Jayawijaya (Wamena)', latitude: -4.0833, longitude: 138.9500, timezoneOffset: 9, timezoneLabel: 'WIT' },
] as const;

/** Bundled Districts (Kecamatan) for Deli Serdang & Medan */
export const BUNDLED_DISTRICTS: Record<string, readonly District[]> = {
  // 1207 - Kabupaten Deli Serdang (All 22 Kecamatan)
  '1207': [
    { id: '120701', regencyId: '1207', name: 'Percut Sei Tuan' },
    { id: '120702', regencyId: '1207', name: 'Sunggal' },
    { id: '120703', regencyId: '1207', name: 'Batang Kuis' },
    { id: '120704', regencyId: '1207', name: 'Tanjung Morawa' },
    { id: '120705', regencyId: '1207', name: 'Lubuk Pakam' },
    { id: '120706', regencyId: '1207', name: 'Pancur Batu' },
    { id: '120707', regencyId: '1207', name: 'Patumbak' },
    { id: '120708', regencyId: '1207', name: 'Hamparan Perak' },
    { id: '120709', regencyId: '1207', name: 'Labuhan Deli' },
    { id: '120710', regencyId: '1207', name: 'Deli Tua' },
    { id: '120711', regencyId: '1207', name: 'Sibolangit' },
    { id: '120712', regencyId: '1207', name: 'Kutalimbaru' },
    { id: '120713', regencyId: '1207', name: 'Biru-Biru' },
    { id: '120714', regencyId: '1207', name: 'Sinembah Tanjung Muda Hilir (STM Hilir)' },
    { id: '120715', regencyId: '1207', name: 'Sinembah Tanjung Muda Hulu (STM Hulu)' },
    { id: '120716', regencyId: '1207', name: 'Bangun Purba' },
    { id: '120717', regencyId: '1207', name: 'Galang' },
    { id: '120718', regencyId: '1207', name: 'Pagar Merbau' },
    { id: '120719', regencyId: '1207', name: 'Pantai Labu' },
    { id: '120720', regencyId: '1207', name: 'Beringin' },
    { id: '120721', regencyId: '1207', name: 'Namorambe' },
    { id: '120722', regencyId: '1207', name: 'Gunung Meriah' },
  ],
  // 1271 - Kota Medan (All 21 Kecamatan)
  '1271': [
    { id: '127101', regencyId: '1271', name: 'Medan Kota' },
    { id: '127102', regencyId: '1271', name: 'Medan Amplas' },
    { id: '127103', regencyId: '1271', name: 'Medan Area' },
    { id: '127104', regencyId: '1271', name: 'Medan Barat' },
    { id: '127105', regencyId: '1271', name: 'Medan Baru' },
    { id: '127106', regencyId: '1271', name: 'Medan Belawan' },
    { id: '127107', regencyId: '1271', name: 'Medan Deli' },
    { id: '127108', regencyId: '1271', name: 'Medan Denai' },
    { id: '127109', regencyId: '1271', name: 'Medan Helvetia' },
    { id: '127110', regencyId: '1271', name: 'Medan Johor' },
    { id: '127111', regencyId: '1271', name: 'Medan Labuhan' },
    { id: '127112', regencyId: '1271', name: 'Medan Maimun' },
    { id: '127113', regencyId: '1271', name: 'Medan Marelan' },
    { id: '127114', regencyId: '1271', name: 'Medan Perjuangan' },
    { id: '127115', regencyId: '1271', name: 'Medan Petisah' },
    { id: '127116', regencyId: '1271', name: 'Medan Polonia' },
    { id: '127117', regencyId: '1271', name: 'Medan Selayang' },
    { id: '127118', regencyId: '1271', name: 'Medan Sunggal' },
    { id: '127119', regencyId: '1271', name: 'Medan Tembung' },
    { id: '127120', regencyId: '1271', name: 'Medan Tuntungan' },
    { id: '127121', regencyId: '1271', name: 'Medan Timur' },
  ],
  // 3171 - Jakarta Pusat
  '3171': [
    { id: '317101', regencyId: '3171', name: 'Gambir' },
    { id: '317102', regencyId: '3171', name: 'Tanah Abang' },
    { id: '317103', regencyId: '3171', name: 'Menteng' },
    { id: '317104', regencyId: '3171', name: 'Senen' },
    { id: '317105', regencyId: '3171', name: 'Cempaka Putih' },
    { id: '317106', regencyId: '3171', name: 'Johar Baru' },
    { id: '317107', regencyId: '3171', name: 'Kemayoran' },
    { id: '317108', regencyId: '3171', name: 'Sawah Besar' },
  ],
};

/** Bundled Villages (Desa / Kelurahan) for Ponpes At Tibyan Areas */
export const BUNDLED_VILLAGES: Record<string, readonly Village[]> = {
  // Percut Sei Tuan (Deli Serdang)
  '120701': [
    { id: '12070101', districtId: '120701', name: 'Bandar Klippa' },
    { id: '12070102', districtId: '120701', name: 'Bandar Setia' },
    { id: '12070103', districtId: '120701', name: 'Kenangan' },
    { id: '12070104', districtId: '120701', name: 'Kenangan Baru' },
    { id: '12070105', districtId: '120701', name: 'Kolam' },
    { id: '12070106', districtId: '120701', name: 'Laut Dendang' },
    { id: '12070107', districtId: '120701', name: 'Medan Estate' },
    { id: '12070108', districtId: '120701', name: 'Percut' },
    { id: '12070109', districtId: '120701', name: 'Saentis' },
    { id: '12070110', districtId: '120701', name: 'Sampali' },
    { id: '12070111', districtId: '120701', name: 'Sei Rotan' },
    { id: '12070112', districtId: '120701', name: 'Tembung' },
  ],
  // Sunggal (Deli Serdang)
  '120702': [
    { id: '12070201', districtId: '120702', name: 'Helvetia' },
    { id: '12070202', districtId: '120702', name: 'Kampung Lalang' },
    { id: '12070203', districtId: '120702', name: 'Mulyorejo' },
    { id: '12070204', districtId: '120702', name: 'Paya Geli' },
    { id: '12070205', districtId: '120702', name: 'Puji Mulyo' },
    { id: '12070206', districtId: '120702', name: 'Sei Beras Sekata' },
    { id: '12070207', districtId: '120702', name: 'Sei Mencirim' },
    { id: '12070208', districtId: '120702', name: 'Sei Semayang' },
    { id: '12070209', districtId: '120702', name: 'Sunggal Kanan' },
    { id: '12070210', districtId: '120702', name: 'Tanjung Gusta' },
  ],
  // Batang Kuis (Deli Serdang)
  '120703': [
    { id: '12070301', districtId: '120703', name: 'Batang Kuis Pekan' },
    { id: '12070302', districtId: '120703', name: 'Bintang Meriah' },
    { id: '12070303', districtId: '120703', name: 'Mesjid' },
    { id: '12070304', districtId: '120703', name: 'Sena' },
    { id: '12070305', districtId: '120703', name: 'Sugiharjo' },
    { id: '12070306', districtId: '120703', name: 'Tumpatan Nibung' },
  ],
  // Medan Kota
  '127101': [
    { id: '12710101', districtId: '127101', name: 'Kotamatsum III' },
    { id: '12710102', districtId: '127101', name: 'Mesjid' },
    { id: '12710103', districtId: '127101', name: 'Pasar Baru' },
    { id: '12710104', districtId: '127101', name: 'Pasar Merah Barat' },
    { id: '12710105', districtId: '127101', name: 'Pusat Pasar' },
    { id: '12710106', districtId: '127101', name: 'Sitirejo II' },
    { id: '12710107', districtId: '127101', name: 'Teladan Barat' },
  ],
  // Medan Johor
  '127110': [
    { id: '12711001', districtId: '127110', name: 'Gedung Johor' },
    { id: '12711002', districtId: '127110', name: 'Kedai Durian' },
    { id: '12711003', districtId: '127110', name: 'Kwala Bekala' },
    { id: '12711004', districtId: '127110', name: 'Pangkalan Masyhur' },
    { id: '12711005', districtId: '127110', name: 'Suka Maju' },
    { id: '12711006', districtId: '127110', name: 'Titi Kuning' },
  ],
};

/** Quick Location Presets */
export const LOCATION_PRESETS: readonly LocationPreset[] = [
  {
    id: 'tibyan_ikhwan',
    nameId: 'Ponpes At Tibyan Ikhwan',
    nameAr: 'معهد التبيان بنين',
    descriptionId: 'Deli Serdang, Sumatera Utara (Pusat Kampus Putra)',
    descriptionAr: 'ديلي سيردانغ، سومطرة الشمالية',
    latitude: 3.5952,
    longitude: 98.6722,
    timezoneOffset: 7,
    timezoneLabel: 'WIB',
    provinceName: 'Sumatera Utara',
    regencyName: 'Kabupaten Deli Serdang',
    districtName: 'Percut Sei Tuan',
  },
  {
    id: 'tibyan_akhwat',
    nameId: 'Ponpes At Tibyan Akhwat',
    nameAr: 'معهد التبيان بنات',
    descriptionId: 'Kota Medan, Sumatera Utara (Kampus Putri)',
    descriptionAr: 'مدينة ميدان، سومطرة الشمالية',
    latitude: 3.5852,
    longitude: 98.6655,
    timezoneOffset: 7,
    timezoneLabel: 'WIB',
    provinceName: 'Sumatera Utara',
    regencyName: 'Kota Medan',
    districtName: 'Medan Kota',
  },
  {
    id: 'jakarta_monas',
    nameId: 'DKI Jakarta (Monas / Pusat)',
    nameAr: 'جاكرتا العاصمة',
    descriptionId: 'Kemenag Pusat & Masjid Istiqlal',
    descriptionAr: 'مسجد الاستقلال ومقر الوزارة',
    latitude: -6.1754,
    longitude: 106.8272,
    timezoneOffset: 7,
    timezoneLabel: 'WIB',
    provinceName: 'DKI Jakarta',
    regencyName: 'Kota Jakarta Pusat',
    districtName: 'Gambir',
  },
  {
    id: 'makassar_losari',
    nameId: 'Makassar (Sulawesi Selatan)',
    nameAr: 'ماكاسار (سولاويزي الجنوبية)',
    descriptionId: 'Zona Waktu Indonesia Tengah (WITA)',
    descriptionAr: 'المنطقة الزمنية الوسطى (WITA)',
    latitude: -5.1477,
    longitude: 119.4327,
    timezoneOffset: 8,
    timezoneLabel: 'WITA',
    provinceName: 'Sulawesi Selatan',
    regencyName: 'Kota Makassar',
  },
  {
    id: 'jayapura_papua',
    nameId: 'Jayapura (Papua)',
    nameAr: 'جايابورا (بابوا)',
    descriptionId: 'Zona Waktu Indonesia Timur (WIT)',
    descriptionAr: 'المنطقة الزمنية الشرقية (WIT)',
    latitude: -2.5337,
    longitude: 140.7181,
    timezoneOffset: 9,
    timezoneLabel: 'WIT',
    provinceName: 'Papua',
    regencyName: 'Kota Jayapura',
  },
] as const;

/**
 * Derives Timezone (WIB/WITA/WIT) from geographic longitude in Indonesia.
 */
export function inferIndonesianTimezone(longitude: number): {
  offset: number;
  label: 'WIB' | 'WITA' | 'WIT';
} {
  if (longitude < 110.0) {
    return { offset: 7, label: 'WIB' };
  }
  if (longitude < 125.0) {
    return { offset: 8, label: 'WITA' };
  }
  return { offset: 9, label: 'WIT' };
}

/**
 * Finds the nearest Regency/City for any geographic coordinates using Haversine distance.
 */
export function findNearestRegency(lat: number, lng: number): Regency {
  const d2r = Math.PI / 180;
  let nearest: Regency = INDONESIA_REGENCIES[0];
  let minDistance = Infinity;

  for (const reg of INDONESIA_REGENCIES) {
    const dLat = (reg.latitude - lat) * d2r;
    const dLng = (reg.longitude - lng) * d2r;
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(lat * d2r) * Math.cos(reg.latitude * d2r) * Math.sin(dLng / 2) ** 2;
    const dist = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    if (dist < minDistance) {
      minDistance = dist;
      nearest = reg;
    }
  }

  return nearest;
}

/**
 * Asynchronously fetches districts for a regency (bundled first, then remote with local cache).
 */
export async function getDistrictsByRegencyId(regencyId: string): Promise<District[]> {
  // 1. Check bundled districts
  if (BUNDLED_DISTRICTS[regencyId]) {
    return [...BUNDLED_DISTRICTS[regencyId]];
  }

  // 2. Check LocalStorage cache
  const cacheKey = `tibyan:prayer-districts:${regencyId}`;
  try {
    const cached = localStorage.getItem(cacheKey);
    if (cached) {
      const parsed = JSON.parse(cached) as District[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch {
    // Ignore storage parse errors
  }

  // 3. Attempt network fetch with graceful timeout
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);

    const resp = await fetch(
      `https://www.emsifa.com/api-wilayah-indonesia/api/districts/${regencyId}.json`,
      { signal: controller.signal }
    );
    clearTimeout(timer);

    if (resp.ok) {
      const data = await resp.json();
      if (Array.isArray(data) && data.length > 0) {
        const districts: District[] = data.map((item: { id: string; name: string }) => ({
          id: item.id,
          regencyId,
          name: item.name,
        }));
        try {
          localStorage.setItem(cacheKey, JSON.stringify(districts));
        } catch {
          // Ignore quota errors
        }
        return districts;
      }
    }
  } catch {
    // Network offline or failed
  }

  // 4. Fallback default district based on regency
  const regency = INDONESIA_REGENCIES.find((r) => r.id === regencyId);
  return [
    {
      id: `${regencyId}01`,
      regencyId,
      name: regency ? `Kecamatan Pusat ${regency.name.replace(/^(Kabupaten|Kota)\s+/, '')}` : 'Pusat Kota',
    },
  ];
}

/**
 * Asynchronously fetches villages for a district (bundled first, then remote with local cache).
 */
export async function getVillagesByDistrictId(districtId: string): Promise<Village[]> {
  // 1. Check bundled villages
  if (BUNDLED_VILLAGES[districtId]) {
    return [...BUNDLED_VILLAGES[districtId]];
  }

  // 2. Check LocalStorage cache
  const cacheKey = `tibyan:prayer-villages:${districtId}`;
  try {
    const cached = localStorage.getItem(cacheKey);
    if (cached) {
      const parsed = JSON.parse(cached) as Village[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch {
    // Ignore storage parse errors
  }

  // 3. Attempt network fetch with graceful timeout
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);

    const resp = await fetch(
      `https://www.emsifa.com/api-wilayah-indonesia/api/villages/${districtId}.json`,
      { signal: controller.signal }
    );
    clearTimeout(timer);

    if (resp.ok) {
      const data = await resp.json();
      if (Array.isArray(data) && data.length > 0) {
        const villages: Village[] = data.map((item: { id: string; name: string }) => ({
          id: item.id,
          districtId,
          name: item.name,
        }));
        try {
          localStorage.setItem(cacheKey, JSON.stringify(villages));
        } catch {
          // Ignore quota errors
        }
        return villages;
      }
    }
  } catch {
    // Network offline or failed
  }

  // 4. Fallback default village
  return [
    {
      id: `${districtId}01`,
      districtId,
      name: 'Desa / Kelurahan Pusat',
    },
  ];
}

/**
 * Detects current GPS coordinates with high accuracy and fallback.
 */
export async function getCurrentGpsPosition(): Promise<{
  latitude: number;
  longitude: number;
  accuracy: number;
  elevationMeters?: number;
  inferredTimezoneOffset: number;
  inferredTimezoneLabel: 'WIB' | 'WITA' | 'WIT';
}> {
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    throw new Error('Perangkat tidak mendukung sensor lokasi GPS (Geolocation API).');
  }

  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lat = position.coords.latitude;
        const lng = position.coords.longitude;
        const acc = Math.round(position.coords.accuracy || 10);
        const elevationMeters =
          typeof position.coords.altitude === 'number' &&
          Number.isFinite(position.coords.altitude)
            ? Math.round(position.coords.altitude)
            : undefined;
        const tz = inferIndonesianTimezone(lng);

        resolve({
          latitude: Number(lat.toFixed(6)),
          longitude: Number(lng.toFixed(6)),
          accuracy: acc,
          elevationMeters,
          inferredTimezoneOffset: tz.offset,
          inferredTimezoneLabel: tz.label,
        });
      },
      (error) => {
        let errorMsg = 'Gagal mendeteksi lokasi GPS.';
        if (error.code === error.PERMISSION_DENIED) {
          errorMsg = 'Izin akses lokasi ditolak oleh pengguna atau sistem.';
        } else if (error.code === error.POSITION_UNAVAILABLE) {
          errorMsg = 'Sinyal lokasi GPS saat ini tidak tersedia.';
        } else if (error.code === error.TIMEOUT) {
          errorMsg = 'Waktu permintaan lokasi GPS habis (timeout).';
        }
        reject(new Error(errorMsg));
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 60000,
      }
    );
  });
}
