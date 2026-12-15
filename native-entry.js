import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

if (Capacitor.isNativePlatform()) {
  window.ShoeRackNative = {
    async shareBackup(filename, data) {
      const file = await Filesystem.writeFile({
        path: filename,
        data,
        directory: Directory.Cache,
        encoding: Encoding.UTF8
      });
      await Share.share({
        title: '신발장 백업',
        url: file.uri,
        dialogTitle: '백업 파일 저장 또는 공유'
      });
    }
  };
}
