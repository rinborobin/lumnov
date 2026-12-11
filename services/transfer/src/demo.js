// Stand-ins for CamDigiKey sign-in (citizens) and commune staff accounts (officers).
// All fake, matching mocks/adapter/placeholder.json. On Day 1, point these at people in the
// organizer data, or sign-in will fail the identity check.

const kyc = (idNumber, lastNameKh, firstNameKh, lastNameEn, firstNameEn, gender, dob) => ({
  idNumber,
  lastNameKh,
  firstNameKh,
  lastNameEn,
  firstNameEn,
  gender,
  dob,
});

export const DEMO_CITIZENS = [
  {
    ...kyc('010682723', 'ចាន់', 'សុភា', 'CHAN', 'SOPHEA', 'F', '1999-06-15'),
    scenario: 'Moves from her parents’ home in Prey Veng to a rented room in Phnom Penh',
  },
  {
    ...kyc('010682101', 'ចាន់', 'វុទ្ធី', 'CHAN', 'VUTHY', 'M', '1968-04-12'),
    scenario: 'Head of a family of four: must name the next head before leaving',
  },
  {
    ...kyc('030927455', 'សុខ', 'ពិសិដ្ឋ', 'SOK', 'PISETH', 'M', '1990-12-02'),
    scenario: 'Lives alone: his old household closes when he moves',
  },
  {
    ...kyc('020451302', 'លឹម', 'ចន្ធូ', 'LIM', 'CHANTHOU', 'F', '1983-07-08'),
    scenario: 'ID card expired: the move goes through with a warning',
  },
  {
    ...kyc('010682723', 'ចាន់', 'សុភា', 'CHAN', 'SOPHIA', 'F', '1999-06-15'),
    scenario: 'Name does not match the registry (SOPHIA): stopped at the identity check',
    mismatch: true,
  },
];

export const DEMO_OFFICERS = [
  { id: 'OFF-120401', name: 'Chea Sokunthea', commune: '120401', communeEn: 'Phsar Depou Ti Muoy', communeKh: 'សង្កាត់ផ្សារដេប៉ូទី១' },
  { id: 'OFF-120101', name: 'Mao Rithy', commune: '120101', communeEn: 'Tonle Basak', communeKh: 'សង្កាត់ទន្លេបាសាក់' },
  { id: 'OFF-141001', name: 'Ouk Vannak', commune: '141001', communeEn: 'Kampong Leav', communeKh: 'សង្កាត់កំពង់លាវ' },
];

export function findOfficer(officerId) {
  return DEMO_OFFICERS.find((o) => o.id === officerId);
}
