import {
  appendPhotosToMediaList,
  formatAudioDuration,
  parseScrapbookMediaList,
  parseSpokenExpense,
  removePhotoFromMediaList,
  serializeScrapbookMediaList,
} from '../scrapbookMedia';

describe('scrapbookMedia multi-image & spoken expense helpers', () => {
  test('promotes legacy single-image entry cleanly and round-trips multi-photo entries', () => {
    const legacy = parseScrapbookMediaList({
      imageUri: 'file://snap1.jpg',
      markupsJson: '{"strokes":[],"pins":[{"id":"p1","text":"Cafe","x":0.5,"y":0.5,"color":"#fff"}]}',
      mediaJson: null,
    });

    expect(legacy).toHaveLength(1);
    expect(legacy[0].uri).toBe('file://snap1.jpg');
    expect(legacy[0].markups.pins[0].text).toBe('Cafe');

    const added = appendPhotosToMediaList(legacy, ['file://snap2.jpg', 'file://snap3.jpg'], (i) => `new_${i}`);
    expect(added).toHaveLength(3);

    const packed = serializeScrapbookMediaList(added);
    expect(packed.imageUri).toBe('file://snap1.jpg');

    const unpacked = parseScrapbookMediaList(packed);
    expect(unpacked).toHaveLength(3);
    expect(unpacked[2].uri).toBe('file://snap3.jpg');
  });

  test('never deletes the final remaining photo in a scrapbook entry', () => {
    const single = [{ id: 'cover', uri: 'file://only.jpg', markups: { strokes: [], pins: [] } }];
    expect(removePhotoFromMediaList(single, 'cover')).toHaveLength(1);

    const pair = appendPhotosToMediaList(single, ['file://two.jpg'], () => 'two');
    const afterDelete = removePhotoFromMediaList(pair, 'cover');
    expect(afterDelete).toHaveLength(1);
    expect(afterDelete[0].id).toBe('two');
  });

  test('parses amount, category, and note from spoken expense phrases', () => {
    expect(parseSpokenExpense('Lunch 650 at Cafe Blossom')).toEqual({
      amountStr: '650',
      category: 'Coffee',
      note: 'Lunch at Cafe Blossom',
    });

    expect(parseSpokenExpense('Uber cab 420.50 to airport')).toEqual({
      amountStr: '420.50',
      category: 'Transport',
      note: 'Uber cab to airport',
    });
  });

  test('formats audio duration cleanly as m:ss', () => {
    expect(formatAudioDuration(14)).toBe('0:14');
    expect(formatAudioDuration(75)).toBe('1:15');
  });
});
