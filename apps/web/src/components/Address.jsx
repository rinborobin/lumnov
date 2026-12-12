// An address from the registry: house and street, village and commune, district and province,
// then the same in Khmer. place: { houseNo, street, villageCode, address: { province, district,
// commune, village } } where each level is { code, nameEn, nameKh }; address may be missing.
export function Address({ place }) {
  const { address, houseNo, street, villageCode } = place;
  const firstLine = [houseNo && `House ${houseNo}`, street].filter(Boolean).join(', ');
  if (!address) {
    return <p className="address__line">{firstLine || 'No house number'}, village code {villageCode}</p>;
  }
  return (
    <div className="address">
      {firstLine && <p className="address__line">{firstLine}</p>}
      <p className="address__line address__line--strong">
        {address.village.nameEn}, {address.commune.nameEn}
      </p>
      <p className="address__line">
        {address.district.nameEn}, {address.province.nameEn}
      </p>
      <p className="address__kh" lang="km">
        {address.village.nameKh} {address.commune.nameKh} {address.district.nameKh} {address.province.nameKh}
      </p>
    </div>
  );
}
