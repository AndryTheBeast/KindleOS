package pdf

func decodeJBIG2(b, globals []byte, w, h int) []byte { return nil }
func mixedFax(b []byte, k, cols, rows int, black1, align bool) []byte {
	return whiteTail(nil, (cols+7)/8*rows, black1)
}
