// M2 Firebase connectivity smoke test. Replaced by the real app shell in later milestones.
import React, {useState} from 'react';
import {Button, SafeAreaView, ScrollView, Text, StyleSheet} from 'react-native';
import {getAuth, createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut, deleteUser} from '@react-native-firebase/auth';
import {getFirestore, doc, setDoc, getDocFromServer, deleteDoc, serverTimestamp} from '@react-native-firebase/firestore';

export default function App() {
  const [log, setLog] = useState<string[]>(['Ready']);
  const add = (m: string) => setLog(l => [...l, m]);

  const run = async () => {
    try {
      const stamp = Date.now();
      const email = `smoketest+${stamp}@example.com`;
      const password = `Tmp-${stamp}-${Math.random().toString(36).slice(2)}A1!`;
      const a = getAuth();
      const cred = await createUserWithEmailAndPassword(a, email, password);
      add(`AUTH register OK uid=${cred.user.uid.slice(0, 6)}…`);
      await signOut(a);
      const again = await signInWithEmailAndPassword(a, email, password);
      add(`AUTH login OK same uid=${again.user.uid === cred.user.uid}`);
      const ref = doc(getFirestore(), 'users', again.user.uid, 'settings', 'smoke');
      await setDoc(ref, {hello: 'world', createdAt: serverTimestamp()});
      add('FIRESTORE write OK');
      const snap = await getDocFromServer(ref);
      add(`FIRESTORE read OK from server=${!snap.metadata.fromCache} hello=${snap.data()?.hello}`);
      await deleteDoc(ref);
      await deleteUser(again.user);
      add('CLEANUP OK (doc + test user deleted)');
    } catch (e: any) {
      add(`ERROR ${e?.code ?? ''} ${e?.message ?? e}`);
    }
  };

  return (
    <SafeAreaView style={s.c}>
      <Text style={s.t}>Firebase smoke test</Text>
      <Button title="Run smoke test" onPress={run} />
      <ScrollView>
        {log.map((l, i) => (
          <Text key={i} testID="log" style={s.l}>{l}</Text>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  c: {flex: 1, padding: 20, paddingTop: 60},
  t: {fontSize: 22, marginBottom: 12},
  l: {fontSize: 14, marginTop: 6},
});
