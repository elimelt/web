class Hashed:
    def __init__(self, path):
        self.file = open(path, "w+b")
        self.where = {}

    def set(self, key, value):
        self.where[key] = self.file.seek(0, 2)  # the end
        self.file.write(f"{key},{value}\n".encode())

    def get(self, key):
        if key in self.where:
            self.file.seek(self.where[key])
            line = self.file.readline().decode()
            return line[len(key) + 1 : -1]
