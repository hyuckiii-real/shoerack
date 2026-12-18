import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { Browser } from '@capacitor/browser';

if (Capacitor.isNativePlatform()) {
  window.ShoeRackNative = {
    async openExternal(url) {
      const parsed = new URL(url);
      if (parsed.protocol !== 'https:') throw new Error('HTTPS required');
      await Browser.open({url: parsed.href});
    },
    async sharePhoto(dataUrl) {
      const file = await Filesystem.writeFile({
        path: 'shoerack-lens-photo.jpg',
        data: dataUrl.split(',')[1],
        directory: Directory.Cache
      });
      await Share.share({title: '신발 사진 공유', url: file.uri, dialogTitle: '사진 검색 앱 선택'});
    },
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
