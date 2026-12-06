import localUnitTest from './LocalUnit.test';
import nativeStoreTest from './NativeStore.test';
import lifeToolLogTest from './LifeToolLog.test';

export default function testsuite() {
  localUnitTest();
  nativeStoreTest();
  lifeToolLogTest();
}
