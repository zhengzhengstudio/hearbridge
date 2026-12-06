import localUnitTest from './LocalUnit.test';
import offlinePrivacyTest from './OfflinePrivacy.test';
import lifeToolLogTest from './LifeToolLog.test';

export default function testsuite() {
  localUnitTest();
  offlinePrivacyTest();
  lifeToolLogTest();
}
